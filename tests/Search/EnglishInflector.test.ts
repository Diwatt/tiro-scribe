import { EnglishInflector } from '@/Search';

describe(EnglishInflector, () => {
    const inflector = new EnglishInflector();

    it('pluralizes regular and sibilant nouns', () => {
        expect(inflector.pluralize('cat')).toEqual(['cats']);
        expect(inflector.pluralize('box')).toEqual(['boxes']);
        expect(inflector.pluralize('bush')).toEqual(['bushes']);
        expect(inflector.pluralize('city')).toEqual(['cities']);
    });

    it('pluralizes irregular nouns and returns every plural form', () => {
        expect(inflector.pluralize('child')).toEqual(['children']);
        expect(inflector.pluralize('mouse')).toEqual(['mice']);
        expect(inflector.pluralize('person')).toEqual(['persons', 'people']);
        expect(inflector.pluralize('criterion')).toEqual(['criteria']);
    });

    it('keeps uninflected nouns untouched', () => {
        expect(inflector.pluralize('sheep')).toEqual(['sheep']);
        expect(inflector.pluralize('series')).toEqual(['series']);
        expect(inflector.pluralize('information')).toEqual(['information']);
    });

    it('singularizes regular plurals', () => {
        expect(inflector.singularize('cats')).toEqual(['cat']);
        expect(inflector.singularize('boxes')).toEqual(['box']);
        expect(inflector.singularize('cities')).toEqual(['city', 'citie']);
    });

    it('singularizes irregular plurals and returns every singular form', () => {
        expect(inflector.singularize('children')).toEqual(['child']);
        expect(inflector.singularize('people')).toEqual(['person']);
        expect(inflector.singularize('criteria')).toEqual(['criterion']);
        expect(inflector.singularize('indices')).toEqual(['index', 'indix', 'indice']);
    });

    it('leaves an unknown plural unchanged', () => {
        expect(inflector.singularize('chtulu')).toEqual(['chtulu']);
    });
});
