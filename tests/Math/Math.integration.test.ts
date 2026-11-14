/**
 * Math Module Integration Tests - ZOMBIE Methodology
 *
 * Tests interactions between VectorProjection, the log-mel spectrogram
 * (AsrMelSpectrogram) and ProjectionMatrixFactory
 *
 * Z - Zero: Test zero/empty inputs and edge cases
 * O - One: Test single element/minimal inputs
 * M - Many: Test with multiple elements and typical cases
 * B - Boundaries: Test boundary conditions and limits
 * I - Interfaces: Test public API and contract compliance
 * E - Exceptions: Test error handling and edge cases
 */

import { AsrMelSpectrogram } from '../../src/InferenceModel/Asr/Parakeet/AsrMelSpectrogram';
import { VectorProjection } from '../../src/Math/VectorProjection';
import { ProjectionMatrixFactory } from '../../src/Math/ProjectionMatrixFactory';
import { Cryptography } from '../../src/Security/Cryptography';

const FLAT_MEL_FILTERS: readonly (readonly number[])[] = Array.from(
    { length: AsrMelSpectrogram.NUM_MELS },
    () => new Array<number>(AsrMelSpectrogram.N_FFT / 2 + 1).fill(1),
);

describe('Math Module Integration - ZOMBIE Tests', () => {
    let crypto: Cryptography;
    let projectionFactory: ProjectionMatrixFactory;
    let spectrogram: AsrMelSpectrogram;
    let masterKey: string;

    beforeEach(() => {
        crypto = new Cryptography();
        masterKey = crypto.keyFromPassword('integration-test-key', crypto.salt('test', 'integration'));
        projectionFactory = new ProjectionMatrixFactory(crypto, 'test-integration-salt');
        spectrogram = AsrMelSpectrogram.create(FLAT_MEL_FILTERS);
    });

    describe('Z - Zero Tests', () => {
        it('should throw for zero-dimensional projection (orthonormalize requires non-empty matrix)', () => {
            expect(() => projectionFactory.create(masterKey, 0, 0)).toThrow();
        });

        it('should handle zero audio values projection', () => {
            const matrix = projectionFactory.create(masterKey, 80, 40);
            const projection = new VectorProjection(matrix);
            const zeroValues = new Float32Array(0);
            expect(() => projection.project(Array.from(zeroValues))).toThrow();
        });

        it('should handle silent audio through full pipeline', () => {
            const silentAudio = new Float32Array(1600).fill(0);
            const spectrogramValues = spectrogram.compute(silentAudio);
            const matrix = projectionFactory.create(masterKey, spectrogramValues.length, 10);
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(spectrogramValues));
            expect(result).toHaveLength(10);
            result.forEach(val => expect(Number.isFinite(val)).toBe(true));
        });
    });

    describe('O - One Tests', () => {
        it('should handle single dimensional projection', () => {
            const audio = new Float32Array(800).fill(0.1);
            const spectrogramValues = spectrogram.compute(audio);
            const matrix = projectionFactory.create(masterKey, spectrogramValues.length, 1);
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(spectrogramValues));
            expect(result).toHaveLength(1);
        });
    });

    describe('M - Many Tests', () => {
        it('should handle different projection dimensions with same audio', () => {
            const audio = new Float32Array(1600);
            for (let i = 0; i < audio.length; i++) {
                audio[i] = Math.sin(2 * Math.PI * 440 * i / 16000) * 0.1;
            }

            const spectrogramValues = spectrogram.compute(audio);
            const dimensions = [1, 5, 10]; // Reduced dimensions for performance

            const results = dimensions.map(dim => {
                const matrix = projectionFactory.create(masterKey, spectrogramValues.length, dim);
                const projection = new VectorProjection(matrix);
                return projection.project(Array.from(spectrogramValues));
            });

            dimensions.forEach((dim, i) => {
                expect(results[i]).toHaveLength(dim);
            });
        });

        it('should handle multiple keys with same audio', () => {
            const audio = new Float32Array(1600).fill(0.1);
            const spectrogramValues = spectrogram.compute(audio);

            const keys = [
                crypto.keyFromPassword('key1', crypto.salt('test', 'projection')),
                crypto.keyFromPassword('key2', crypto.salt('test', 'projection')),
                crypto.keyFromPassword('key3', crypto.salt('test', 'projection'))
            ];

            const results = keys.map(key => {
                const matrix = projectionFactory.create(key, spectrogramValues.length, 20);
                const projection = new VectorProjection(matrix);
                return projection.project(Array.from(spectrogramValues));
            });

            results.forEach(result => {
                expect(result).toHaveLength(20);
            });

            // Different keys should produce different results
            expect(results[0]).not.toEqual(results[1]);
            expect(results[1]).not.toEqual(results[2]);
            expect(results[0]).not.toEqual(results[2]);
        });

        it('should handle complex audio through full pipeline', () => {
            const complexAudio = new Float32Array(1600); // Reduced length for performance
            for (let i = 0; i < complexAudio.length; i++) {
                const t = i / 16000;
                complexAudio[i] = (
                    Math.sin(2 * Math.PI * 440 * t) * 0.3 +  // 440Hz
                    Math.sin(2 * Math.PI * 880 * t) * 0.2 +  // 880Hz
                    Math.sin(2 * Math.PI * 1320 * t) * 0.1 + // 1320Hz
                    (Math.random() - 0.5) * 0.05              // Noise
                );
            }

            const spectrogramValues = spectrogram.compute(complexAudio);
            const matrix = projectionFactory.create(masterKey, spectrogramValues.length, 10); // Reduced dimension
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(spectrogramValues));

            expect(result).toHaveLength(10);
            result.forEach(val => {
                expect(Number.isFinite(val)).toBe(true);
                expect(Math.abs(val)).toBeLessThan(1000); // Reasonable magnitude
            });
        });
    });

    describe('B - Boundary Tests', () => {
        it('should handle maximum amplitude audio through pipeline', () => {
            const maxAudio = new Float32Array(1600);
            for (let i = 0; i < maxAudio.length; i++) {
                maxAudio[i] = i % 2 === 0 ? 1 : -1;
            }

            const spectrogramValues = spectrogram.compute(maxAudio);
            const matrix = projectionFactory.create(masterKey, spectrogramValues.length, 32);
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(spectrogramValues));

            expect(result).toHaveLength(32);
            result.forEach(val => expect(Number.isFinite(val)).toBe(true));
        });

        it('should handle very long audio through pipeline', () => {
            const longAudio = new Float32Array(3200); // Reduced from 16000 for performance
            for (let i = 0; i < longAudio.length; i++) {
                longAudio[i] = Math.sin(2 * Math.PI * 440 * i / 16000) * 0.1;
            }

            const spectrogramValues = spectrogram.compute(longAudio);
            const matrix = projectionFactory.create(masterKey, spectrogramValues.length, 10); // Reduced dimension
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(spectrogramValues));

            expect(result).toHaveLength(10);
            expect(spectrogramValues.length).toBeGreaterThan(100); // Many frames (reduced expectation)
            result.forEach(val => expect(Number.isFinite(val)).toBe(true));
        });

        it('should handle extreme projection ratios', () => {
            const audio = new Float32Array(800).fill(0.1);
            const spectrogramValues = spectrogram.compute(audio);

            // Very high compression
            const highCompressionMatrix = projectionFactory.create(masterKey, spectrogramValues.length, 1);
            const highCompressionProjection = new VectorProjection(highCompressionMatrix);
            const highCompressionResult = highCompressionProjection.project(Array.from(spectrogramValues));
            expect(highCompressionResult).toHaveLength(1);

            // Very low compression
            const lowCompressionMatrix = projectionFactory.create(masterKey, spectrogramValues.length, Math.min(spectrogramValues.length, 200));
            const lowCompressionProjection = new VectorProjection(lowCompressionMatrix);
            const lowCompressionResult = lowCompressionProjection.project(Array.from(spectrogramValues));
            expect(lowCompressionResult).toHaveLength(Math.min(spectrogramValues.length, 200));
        });
    });

    describe('I - Interface Tests', () => {
        it('should maintain type consistency across pipeline', () => {
            const audio = new Float32Array(1600).fill(0.1);
            const spectrogramValues = spectrogram.compute(audio);
            const matrix = projectionFactory.create(masterKey, spectrogramValues.length, 32);
            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(spectrogramValues));

            expect(audio).toBeInstanceOf(Float32Array);
            expect(spectrogramValues).toBeInstanceOf(Float32Array);
            expect(Array.isArray(matrix)).toBe(true);
            expect(Array.isArray(result)).toBe(true);
            expect(result.every(val => typeof val === 'number')).toBe(true);
        });

        it('should maintain immutability across pipeline', () => {
            const audio = new Float32Array(1600).fill(0.1);
            const originalAudio = new Float32Array(audio);
            const spectrogramValues = spectrogram.compute(audio);
            const originalSpectrogramValues = new Float32Array(spectrogramValues);

            const matrix = projectionFactory.create(masterKey, spectrogramValues.length, 32);
            const originalMatrix = structuredClone(matrix);

            const projection = new VectorProjection(matrix);
            const result = projection.project(Array.from(spectrogramValues));

            // Verify inputs haven't changed
            expect(audio).toEqual(originalAudio);
            expect(spectrogramValues).toEqual(originalSpectrogramValues);
            expect(matrix).toEqual(originalMatrix);
        });

        it('should provide deterministic results across pipeline', () => {
            const audio = new Float32Array(1600);
            for (let i = 0; i < audio.length; i++) {
                audio[i] = Math.sin(2 * Math.PI * 440 * i / 16000) * 0.1;
            }

            const firstPass = spectrogram.compute(audio);
            const secondPass = spectrogram.compute(audio);
            expect(firstPass).toEqual(secondPass);

            const matrix = projectionFactory.create(masterKey, firstPass.length, 32);
            const projection = new VectorProjection(matrix);

            const result1 = projection.project(Array.from(firstPass));
            const result2 = projection.project(Array.from(secondPass));
            expect(result1).toEqual(result2);
        });
    });

    describe('E - Exception Tests', () => {
        it('should handle audio too short for a frame gracefully', () => {
            const shortAudio = new Float32Array(100); // Shorter than the hop length (160)
            const result = spectrogram.compute(shortAudio);
            expect(result).toBeInstanceOf(Float32Array);
            expect(result.every(val => Number.isFinite(val))).toBe(true);
        });

        it('should handle projection dimension mismatch', () => {
            const audio = new Float32Array(1600).fill(0.1);
            const spectrogramValues = spectrogram.compute(audio);

            const wrongDimMatrix = projectionFactory.create(masterKey, spectrogramValues.length + 10, 32);
            const projection = new VectorProjection(wrongDimMatrix);

            expect(() => projection.project(Array.from(spectrogramValues))).toThrow();
        });

        it('should handle corrupted audio data', () => {
            const corruptedAudio = new Float32Array(1600);
            for (let i = 0; i < corruptedAudio.length; i++) {
                corruptedAudio[i] = i % 10 === 0 ? Number.NaN : 0.1;
            }

            expect(() => spectrogram.compute(corruptedAudio)).not.toThrow(); // Should handle gracefully
        });

        it('should handle extreme pipeline configurations', () => {
            // TODO: Large projection dimensions (1000) cause multiplyScalar errors.
            // This needs investigation into vector/matrix math limits.
            const audio = new Float32Array(1600).fill(0.1);
            const spectrogramValues = spectrogram.compute(audio);

            // Very large projection
            const largeMatrix = projectionFactory.create(masterKey, spectrogramValues.length, 1000);
            const largeProjection = new VectorProjection(largeMatrix);
            expect(() => largeProjection.project(Array.from(spectrogramValues))).not.toThrow();

            // Very small projection
            const smallMatrix = projectionFactory.create(masterKey, spectrogramValues.length, 1);
            const smallProjection = new VectorProjection(smallMatrix);
            expect(() => smallProjection.project(Array.from(spectrogramValues))).not.toThrow();
        });
    });
});
