/**
 * FrameTaper - softens the two ends of one audio frame before its spectrum
 * is measured, so the hard cut does not invent false high sounds.
 */
export class FrameTaper {
    /** Hamming taper: 0.54 - 0.46 * cos(2*pi*i/(size-1)). */
    public static getHammingTaperOf(size: number): Float64Array {
        const taper = new Float64Array(size);
        for (let index = 0; index < size; index += 1) {
            taper[index] = size > 1 ? 0.54 - 0.46 * Math.cos((2 * Math.PI * index) / (size - 1)) : 1;
        }

        return taper;
    }

    /** Gaussian taper centred on the frame, sigma = size / sigmaDivisor. */
    public static getGaussianTaperOf(size: number, sigmaDivisor: number): Float64Array {
        const taper = new Float64Array(size);
        const sigma = size / sigmaDivisor;
        const centre = (size - 1) / 2;
        for (let index = 0; index < size; index += 1) {
            const distance = (index - centre) / sigma;
            taper[index] = Math.exp(-0.5 * distance * distance);
        }

        return taper;
    }
}
