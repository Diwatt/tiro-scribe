jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));

import { Localization } from '@/Localization';
import { ScenarioLoaderScreen } from '@/Scenario/Screen/ScenarioLoaderScreen';
import { ScenarioPresenter } from '@/ViewModel/Scenario/ScenarioPresenter';
import { MissingPackView } from '@/ViewModel/Scenario/Value/MissingPackView';
import { PackControlView } from '@/ViewModel/Scenario/Value/PackControlView';
import { PackHeadingView } from '@/ViewModel/Scenario/Value/PackHeadingView';
import { ScenarioPackView } from '@/ViewModel/Scenario/Value/ScenarioPackView';
import { ScenarioGuestView } from '@/ViewModel/Scenario/Value/ScenarioGuestView';
import { ScenarioProgressView } from '@/ViewModel/Scenario/Value/ScenarioProgressView';
import { ScenarioTherapistView } from '@/ViewModel/Scenario/Value/ScenarioTherapistView';

const localization = new Localization();
const LL = localization.getLL();
const formatter = new ScenarioPresenter(localization);

const makePackView = (options: { isRunning?: boolean; pauseLabel?: string | null } = {}): ScenarioPackView =>
    new ScenarioPackView(
        new PackHeadingView('Pack loader', 'Loads a local pack.', 'Sessions go through the real pipeline.'),
        MissingPackView.ABSENT,
        'adb push <packDir> /sdcard/Android/data/com.tiroscribe.app/files/scenario/',
        [
            new ScenarioGuestView('guest-1', 'Invité 1', '6 séances', 'Ingérer cet invité · 6 séances', false),
            new ScenarioGuestView('guest-2', 'Invité 2', '3 séances', 'Terminé', true),
        ],
        new ScenarioTherapistView('Voix de la praticienne non enrôlée', 'Enrôler depuis l’extrait'),
        new ScenarioProgressView('Invité 1 · séance 2 sur 6', 'Durée écoulée : 01:01'),
        new PackControlView(
            options.isRunning ?? false,
            'Tout ingérer',
            options.pauseLabel === undefined ? 'Mettre en pause' : options.pauseLabel,
            null,
            null,
            'Réessayer',
            'Réinitialiser les données du scénario',
        ),
    );

const EXPANDABLE = new Set(['ScenarioGuestRow', 'ScenarioProgressCard', 'ScenarioTherapistRow', 'PillButton']);

const expand = (node: unknown): unknown => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return node;
    }
    if (Array.isArray(node)) {
        return node.map(expand);
    }
    const element = node as { type?: { name?: string } | string; props?: Record<string, unknown> };
    if (typeof element.type === 'function' && element.props !== undefined) {
        const name = (element.type as { name?: string }).name ?? '';
        if (EXPANDABLE.has(name)) {
            return expand((element.type as (props: Record<string, unknown>) => unknown)(element.props));
        }
    }
    if (element.props?.children !== undefined) {
        return { ...element, props: { ...element.props, children: expand(element.props.children) } };
    }

    return node;
};

const collectText = (node: unknown): string[] => {
    if (typeof node === 'string' || typeof node === 'number') {
        return [String(node)];
    }
    if (Array.isArray(node)) {
        return node.flatMap(collectText);
    }
    if (node !== null && typeof node === 'object' && 'props' in node) {
        return collectText((node as { props: { children?: unknown } }).props.children);
    }

    return [];
};

const findButton = (
    node: unknown,
    label: string,
): { isDisabled?: boolean; onPress?: () => void } | undefined => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return undefined;
    }
    if (Array.isArray(node)) {
        for (const child of node) {
            const found = findButton(child, label);
            if (found !== undefined) {
                return found;
            }
        }

        return undefined;
    }
    const element = node as { props?: Record<string, unknown> };
    if (element.props?.label === label) {
        return element.props as { isDisabled?: boolean; onPress?: () => void };
    }

    return findButton(element.props?.children, label);
};

const collectProps = (node: unknown, prop: string): unknown[] => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return [];
    }
    if (Array.isArray(node)) {
        return node.flatMap((child) => collectProps(child, prop));
    }
    const element = node as { props?: Record<string, unknown> };
    const own = element.props?.[prop] === undefined ? [] : [element.props[prop]];
    const child = element.props?.children === undefined ? [] : collectProps(element.props.children, prop);

    return [...own, ...child];
};

describe('ScenarioLoaderScreen', () => {
    it('shows the missing pack notice, the exact push command and the retry action', () => {
        const view = formatter.getMissingPackView('/sdcard/Android/data/com.tiroscribe.app/files/scenario');
        const element = ScenarioLoaderScreen({ view, onReload: jest.fn(), onBack: jest.fn() });

        const texts = collectText(element);
        expect(texts).toContain(view.missingPack.title);
        expect(texts).toContain(view.missingPack.body);
        expect(texts).toContain(view.installCommand);
        expect(collectProps(element, 'label')).toContain(view.control.reloadLabel);
    });

    it('shows the guests, the enrollment line, the progress card and the actions', () => {
        const view = makePackView();
        const element = expand(ScenarioLoaderScreen({ view, onBack: jest.fn() }));

        const texts = collectText(element);
        expect(texts).toContain('Invité 1');
        expect(texts).toContain('Invité 2');
        expect(texts).toContain('Voix de la praticienne non enrôlée');
        expect(texts).toContain('Invité 1 · séance 2 sur 6');
        expect(texts).toContain('Durée écoulée : 01:01');
        expect(texts).toContain('Enrôler depuis l’extrait');
        expect(texts).toContain('Mettre en pause');
        expect(texts).toContain('Tout ingérer');
    });

    it('disables the guest rows and the ingest-all action while a session runs', () => {
        const view = makePackView({ isRunning: true });
        const element = ScenarioLoaderScreen({ view, onBack: jest.fn() });

        const disabled = collectProps(element, 'isDisabled');
        expect(disabled).toContain(true);
    });

    it('shows the reset action and hands the press to the route', () => {
        const view = makePackView();
        const onResetData = jest.fn();
        const element = ScenarioLoaderScreen({ view, onResetData, onBack: jest.fn() });

        const button = findButton(element, view.control.resetLabel);
        button?.onPress?.();

        expect(button?.isDisabled).toBe(false);
        expect(onResetData).toHaveBeenCalledTimes(1);
    });

    it('disables the reset action while a session runs', () => {
        const view = makePackView({ isRunning: true });
        const element = ScenarioLoaderScreen({ view, onBack: jest.fn() });

        expect(findButton(element, view.control.resetLabel)?.isDisabled).toBe(true);
    });

    it('passes the back label from the locale', () => {
        const view = makePackView();
        const element = ScenarioLoaderScreen({ view, onBack: jest.fn() });

        expect(collectProps(element, 'backLabel')).toContain(LL.shell.back());
    });
});
