import { FrenchInflector } from '@/Search';

describe(FrenchInflector, () => {
    const inflector = new FrenchInflector();

    it('pluralizes regular nouns with an s', () => {
        expect(inflector.pluralize('insomnie')).toEqual(['insomnies']);
        expect(inflector.pluralize('maison')).toEqual(['maisons']);
    });

    it('pluralizes nouns ending in al into aux', () => {
        expect(inflector.pluralize('cheval')).toEqual(['chevaux']);
        expect(inflector.pluralize('mal')).toEqual(['maux']);
        expect(inflector.pluralize('travail')).toEqual(['travaux']);
    });

    it('keeps the al plurals of the exception list in s', () => {
        expect(inflector.pluralize('bal')).toEqual(['bals']);
        expect(inflector.pluralize('festival')).toEqual(['festivals']);
    });

    it('pluralizes nouns ending in eau, au, eu and ou with an x', () => {
        expect(inflector.pluralize('peau')).toEqual(['peaux']);
        expect(inflector.pluralize('oiseau')).toEqual(['oiseaux']);
        expect(inflector.pluralize('landau')).toEqual(['landaus']);
        expect(inflector.pluralize('feu')).toEqual(['feux']);
        expect(inflector.pluralize('bijou')).toEqual(['bijoux']);
        expect(inflector.pluralize('chou')).toEqual(['choux']);
    });

    it('keeps the noun exceptions of eau and eu plurals in s', () => {
        expect(inflector.pluralize('pneu')).toEqual(['pneus']);
        expect(inflector.pluralize('bleu')).toEqual(['bleus']);
        expect(inflector.pluralize('emeu')).toEqual(['emeus']);
    });

    it('leaves invariable nouns untouched', () => {
        expect(inflector.pluralize('fils')).toEqual(['fils']);
        expect(inflector.pluralize('prix')).toEqual(['prix']);
        expect(inflector.pluralize('nez')).toEqual(['nez']);
        expect(inflector.pluralize('mille')).toEqual(['mille']);
    });

    it('pluralizes French titles', () => {
        expect(inflector.pluralize('monsieur')).toEqual(['messieurs']);
        expect(inflector.pluralize('madame')).toEqual(['mesdames']);
    });

    it('singularizes regular plural nouns', () => {
        expect(inflector.singularize('insomnies')).toEqual(['insomnie']);
    });

    it('singularizes aux plurals into al or ail', () => {
        expect(inflector.singularize('chevaux')).toEqual(['cheval']);
        expect(inflector.singularize('maux')).toEqual(['mal']);
        expect(inflector.singularize('travaux')).toEqual(['travail']);
        expect(inflector.singularize('journaux')).toEqual(['journal']);
        expect(inflector.singularize('hopitaux')).toEqual(['hopital']);
    });

    it('singularizes x plurals into eau, au, eu and ou', () => {
        expect(inflector.singularize('peaux')).toEqual(['peau']);
        expect(inflector.singularize('landaus')).toEqual(['landau']);
        expect(inflector.singularize('feux')).toEqual(['feu']);
        expect(inflector.singularize('bijoux')).toEqual(['bijou']);
        expect(inflector.singularize('choux')).toEqual(['chou']);
    });

    it('leaves uninflected plurals untouched', () => {
        expect(inflector.singularize('fils')).toEqual(['fils']);
        expect(inflector.singularize('souris')).toEqual(['souris']);
        expect(inflector.singularize('progres')).toEqual(['progres']);
        expect(inflector.singularize('acces')).toEqual(['acces']);
    });

    it('leaves a noun without a singular marker untouched', () => {
        expect(inflector.singularize('maison')).toEqual(['maison']);
    });

    it('singularizes French titles', () => {
        expect(inflector.singularize('messieurs')).toEqual(['monsieur']);
        expect(inflector.singularize('mesdames')).toEqual(['madame']);
    });
});
