import { SpanishInflector } from '@/Search';

describe(SpanishInflector, () => {
    const inflector = new SpanishInflector();

    it('pluralizes vowel-ending nouns with an s', () => {
        expect(inflector.pluralize('pera')).toEqual(['peras']);
        expect(inflector.pluralize('especie')).toEqual(['especies']);
        expect(inflector.pluralize('codigo')).toEqual(['codigos']);
    });

    it('pluralizes consonant-ending nouns with es and z into ces', () => {
        expect(inflector.pluralize('amor')).toEqual(['amores']);
        expect(inflector.pluralize('rey')).toEqual(['reyes']);
        expect(inflector.pluralize('reloj')).toEqual(['relojes']);
        expect(inflector.pluralize('antifaz')).toEqual(['antifaces']);
    });

    it('pluralizes stressed endings without keeping the accent', () => {
        expect(inflector.pluralize('avion')).toEqual(['aviones']);
        expect(inflector.pluralize('aleman')).toEqual(['alemanes']);
        expect(inflector.pluralize('jardin')).toEqual(['jardines']);
        expect(inflector.pluralize('corazon')).toEqual(['corazones']);
        expect(inflector.pluralize('autobus')).toEqual(['autobuses']);
        expect(inflector.pluralize('adios')).toEqual(['adioses']);
        expect(inflector.pluralize('tos')).toEqual(['toses']);
    });

    it('keeps uninflected nouns untouched', () => {
        expect(inflector.pluralize('lunes')).toEqual(['lunes']);
        expect(inflector.pluralize('miercoles')).toEqual(['miercoles']);
        expect(inflector.pluralize('analisis')).toEqual(['analisis']);
        expect(inflector.pluralize('rodapies')).toEqual(['rodapies']);
    });

    it('singularizes vowel-ending plurals', () => {
        expect(inflector.singularize('peras')).toEqual(['pera']);
        expect(inflector.singularize('especies')).toEqual(['especie']);
        expect(inflector.singularize('codigos')).toEqual(['codigo']);
    });

    it('singularizes consonant plurals and ces into z', () => {
        expect(inflector.singularize('amores')).toEqual(['amor']);
        expect(inflector.singularize('reyes')).toEqual(['rey']);
        expect(inflector.singularize('relojes')).toEqual(['reloj']);
        expect(inflector.singularize('antifaces')).toEqual(['antifaz']);
    });

    it('singularizes stressed plurals into their accent-free singular', () => {
        expect(inflector.singularize('aviones')).toEqual(['avion']);
        expect(inflector.singularize('alemanes')).toEqual(['aleman']);
        expect(inflector.singularize('jardines')).toEqual(['jardin']);
        expect(inflector.singularize('autobuses')).toEqual(['autobus']);
        expect(inflector.singularize('adioses')).toEqual(['adios']);
        expect(inflector.singularize('toses')).toEqual(['tos']);
    });

    it('keeps uninflected nouns untouched', () => {
        expect(inflector.singularize('lunes')).toEqual(['lunes']);
        expect(inflector.singularize('analisis')).toEqual(['analisis']);
        expect(inflector.singularize('rodapies')).toEqual(['rodapies']);
    });
});
