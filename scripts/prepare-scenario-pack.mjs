#!/usr/bin/env node
/**
 * prepare-scenario-pack.mjs - builds a self-contained audio pack for the
 * in-app scenario loader (EXPO_PUBLIC_SCENARIO_MODE=1) from a simple JSON
 * description: every guest session is converted with ffmpeg to 16 kHz mono
 * 16-bit PCM WAV, bounded to its target duration, and written with a
 * manifest.json that orders guests guest by guest and staggers the session
 * dates over several weeks.
 *
 * Usage:
 *   node scripts/prepare-scenario-pack.mjs <description.json> [--out <packDir>] [--start-date <YYYY-MM-DD>]
 *
 * Description (JSON):
 * {
 *   "packId": "metamorphose",
 *   "startDate": "2026-01-05",          // optional, first session date
 *   "defaultDurationSec": 1500,         // optional, 20 to 30 min target (default 25 min)
 *   "guests": [
 *     {
 *       "id": "guest-1",
 *       "label": "Invité 1",
 *       "sessions": [
 *         { "source": "/abs/episode-1.mp3", "startSec": 45, "durationSec": 1500 }
 *       ]
 *     }
 *   ],
 *   "practitionerSample": { "source": "/abs/animatrice.m4a", "startSec": 0, "durationSec": 45 }
 * }
 *
 * A session without recordedAt is placed on a 1-to-2-per-week schedule from
 * startDate (day 0, day 3, day 7, day 10, ...). The script prints the exact
 * adb push command for /sdcard/Android/data/<applicationId>/files/scenario/.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_DURATION_SEC = 1500;
const MIN_DURATION_SEC = 1200;
const MAX_DURATION_SEC = 1800;
const SAMPLE_RATE_HZ = 16_000;
const CHANNELS = 1;
const SAMPLE_FORMAT = 'pcm_s16le';
const SESSION_DAY_OFFSETS_IN_WEEK = 2;
const SESSION_SPACING_DAYS = [0, 3];
const SESSION_START_HOUR_UTC = 9;
const DEFAULT_APPLICATION_ID = 'com.tiroscribe.app';
const MANIFEST_VERSION = 1;

class PackDescriptionException extends Error {}

const fail = (message) => {
    throw new PackDescriptionException(message);
};

const readDescription = (descriptionPath) => {
    let raw;
    try {
        raw = readFileSync(descriptionPath, 'utf8');
    } catch {
        fail(`Cannot read the description file: ${descriptionPath}`);
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        fail(`The description file is not valid JSON: ${descriptionPath}`);
    }
    if (!Array.isArray(parsed.guests) || parsed.guests.length === 0) {
        fail('The description must list at least one guest with sessions');
    }
    return parsed;
};

const parseArguments = (argv) => {
    const positional = argv.filter((argument) => !argument.startsWith('--'));
    const flagValue = (name) => {
        const index = argv.indexOf(`--${name}`);
        return index === -1 ? undefined : argv[index + 1];
    };
    if (positional.length === 0) {
        fail('Usage: node scripts/prepare-scenario-pack.mjs <description.json> [--out <packDir>] [--start-date <YYYY-MM-DD>]');
    }
    return {
        descriptionPath: path.resolve(positional[0]),
        packDir: path.resolve(flagValue('out') ?? 'scenario-pack'),
        startDateFlag: flagValue('start-date'),
    };
};

const requireBinary = (binary) => {
    const result = spawnSync(binary, ['-version'], { stdio: 'ignore' });
    if (result.error || result.status !== 0) {
        fail(`${binary} is required on this machine (brew install ffmpeg)`);
    }
};

const normalizeDurationSec = (value, fallback) => {
    if (value === undefined) {
        return fallback;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        fail(`durationSec must be a positive number, got: ${String(value)}`);
    }
    return Math.round(value);
};

const normalizeStartSec = (value) => {
    if (value === undefined) {
        return 0;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        fail(`startSec must be a non-negative number, got: ${String(value)}`);
    }
    return Math.round(value);
};

const slugify = (value) =>
    String(value)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

const sessionIdOf = (guestId, sessionIndex, explicitId) =>
    explicitId !== undefined ? slugify(explicitId) : `${slugify(guestId)}-s${sessionIndex + 1}`;

const firstScheduleDate = (startDateFlag, description) => {
    const value = startDateFlag ?? description.startDate;
    if (value === undefined) {
        return defaultStartDate(description);
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) {
        fail(`startDate must be an ISO day (YYYY-MM-DD), got: ${String(value)}`);
    }
    return parsed;
};

const maxSessionsPerGuest = (description) =>
    description.guests.reduce((maximum, guest) => Math.max(maximum, (guest.sessions ?? []).length), 0);

const defaultStartDate = (description) => {
    const nbWeeks = Math.max(1, Math.ceil(maxSessionsPerGuest(description) / SESSION_DAY_OFFSETS_IN_WEEK));
    const start = new Date();
    start.setUTCDate(start.getUTCDate() - nbWeeks * 7);
    start.setUTCHours(0, 0, 0, 0);
    return start;
};

const scheduledRecordedAt = (startDate, sessionIndex) => {
    const weekIndex = Math.floor(sessionIndex / SESSION_DAY_OFFSETS_IN_WEEK);
    const slotDay = SESSION_SPACING_DAYS[sessionIndex % SESSION_DAY_OFFSETS_IN_WEEK];
    const date = new Date(startDate.getTime());
    date.setUTCDate(date.getUTCDate() + weekIndex * 7 + slotDay);
    date.setUTCHours(SESSION_START_HOUR_UTC, 0, 0, 0);
    return date.toISOString();
};

const resolveRecordedAt = (explicitValue, startDate, sessionIndex) => {
    if (explicitValue === undefined) {
        return scheduledRecordedAt(startDate, sessionIndex);
    }
    const parsed = new Date(explicitValue);
    if (Number.isNaN(parsed.getTime())) {
        fail(`recordedAt must be an ISO date-time, got: ${String(explicitValue)}`);
    }
    return parsed.toISOString();
};

const convertToWav = (sourcePath, targetPath, startSec, durationSec) => {
    mkdirSync(path.dirname(targetPath), { recursive: true });
    const args = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-ss',
        String(startSec),
        '-i',
        sourcePath,
        '-t',
        String(durationSec),
        '-vn',
        '-ac',
        String(CHANNELS),
        '-ar',
        String(SAMPLE_RATE_HZ),
        '-c:a',
        SAMPLE_FORMAT,
        '-sample_fmt',
        's16',
        targetPath,
    ];
    try {
        execFileSync('ffmpeg', args, { stdio: ['ignore', 'inherit', 'inherit'] });
    } catch {
        fail(`ffmpeg failed on ${sourcePath}`);
    }
};

const probeDurationSec = (filePath) => {
    const output = execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', filePath],
        { encoding: 'utf8' },
    ).trim();
    const duration = Number.parseFloat(output);
    if (!Number.isFinite(duration) || duration <= 0) {
        fail(`ffprobe could not read a duration from ${filePath}`);
    }
    return Number(duration.toFixed(3));
};

const buildSession = (guest, guestIndex, sessionIndex, description, packDir, startDate, defaultDurationSec) => {
    const session = guest.sessions[sessionIndex];
    if (session === undefined || typeof session.source !== 'string' || session.source.length === 0) {
        fail(`Guest ${guest.id} session ${sessionIndex + 1} has no source path`);
    }
    if (!path.isAbsolute(session.source)) {
        fail(`Session source must be an absolute path: ${session.source}`);
    }
    const id = sessionIdOf(guest.id, sessionIndex, session.id);
    const durationSec = normalizeDurationSec(session.durationSec, defaultDurationSec);
    const startSec = normalizeStartSec(session.startSec);
    const relativeFile = `${slugify(guest.id)}/${id}.wav`;
    const targetPath = path.join(packDir, relativeFile);
    const recordedAt = resolveRecordedAt(session.recordedAt, startDate, sessionIndex);
    process.stdout.write(`[guest ${guestIndex + 1}] ${id}: ${startSec}s -> +${durationSec}s\n`);
    convertToWav(session.source, targetPath, startSec, durationSec);

    return { id, file: relativeFile, recordedAt, durationSec: probeDurationSec(targetPath) };
};

const buildPractitionerSample = (sample, packDir, defaultDurationSec) => {
    if (sample === undefined) {
        return undefined;
    }
    if (typeof sample.source !== 'string' || !path.isAbsolute(sample.source)) {
        fail('practitionerSample.source must be an absolute path');
    }
    const durationSec = normalizeDurationSec(sample.durationSec, Math.min(defaultDurationSec, 60));
    const startSec = normalizeStartSec(sample.startSec);
    const relativeFile = 'practitioner.wav';
    const targetPath = path.join(packDir, relativeFile);
    process.stdout.write(`[practitioner] ${startSec}s -> +${durationSec}s\n`);
    convertToWav(sample.source, targetPath, startSec, durationSec);

    return { file: relativeFile, durationSec: probeDurationSec(targetPath) };
};

const readApplicationId = () => {
    try {
        const appJson = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '..', 'app.json'), 'utf8'));
        return appJson?.expo?.android?.package ?? DEFAULT_APPLICATION_ID;
    } catch {
        return DEFAULT_APPLICATION_ID;
    }
};

const buildPack = (options) => {
    requireBinary('ffmpeg');
    requireBinary('ffprobe');
    const description = readDescription(options.descriptionPath);
    const defaultDurationSec = normalizeDurationSec(description.defaultDurationSec, DEFAULT_DURATION_SEC);
    if (defaultDurationSec < MIN_DURATION_SEC || defaultDurationSec > MAX_DURATION_SEC) {
        fail(
            `defaultDurationSec must stay between ${MIN_DURATION_SEC / 60} and ${MAX_DURATION_SEC / 60} minutes ` +
                `(a session is 20 to 30 min by default), got ${defaultDurationSec}s`,
        );
    }
    const startDate = firstScheduleDate(options.startDateFlag, description);
    rmSync(options.packDir, { recursive: true, force: true });
    mkdirSync(options.packDir, { recursive: true });

    const guests = description.guests.map((guest, guestIndex) => {
        if (typeof guest.id !== 'string' || guest.id.length === 0) {
            fail(`Guest ${guestIndex + 1} has no id`);
        }
        if (!Array.isArray(guest.sessions) || guest.sessions.length === 0) {
            fail(`Guest ${guest.id} has no session`);
        }
        return {
            id: guest.id,
            label: guest.label ?? guest.id,
            sessions: guest.sessions.map((_, sessionIndex) =>
                buildSession(guest, guestIndex, sessionIndex, description, options.packDir, startDate, defaultDurationSec),
            ),
        };
    });
    const practitionerSample = buildPractitionerSample(
        description.practitionerSample,
        options.packDir,
        defaultDurationSec,
    );
    const manifest = {
        version: MANIFEST_VERSION,
        packId: description.packId ?? 'scenario',
        guests,
        ...(practitionerSample === undefined ? {} : { practitionerSample }),
    };
    writeFileSync(path.join(options.packDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    return manifest;
};

const printPushCommand = (packDir) => {
    const applicationId = readApplicationId();
    const remoteDirectory = `/sdcard/Android/data/${applicationId}/files/scenario`;
    process.stdout.write(`\nPack ready: ${packDir}\n`);
    process.stdout.write(`adb shell mkdir -p ${remoteDirectory}\n`);
    process.stdout.write(`adb push ${packDir}/. ${remoteDirectory}/\n`);
};

const main = () => {
    const options = parseArguments(process.argv.slice(2));
    buildPack(options);
    printPushCommand(options.packDir);
};

try {
    main();
} catch (error) {
    if (error instanceof PackDescriptionException) {
        process.stderr.write(`${error.message}\n`);
        process.exit(1);
    }
    throw error;
}
