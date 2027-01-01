jest.mock('expo-router', () => {
    const React = require('react');
    const Stack = ({ children }: { children?: unknown }) => React.createElement('mock-stack', {}, children);

    return {
        Redirect: ({ href }: { href: string }) => React.createElement('mock-redirect', { href }),
        Stack: Object.assign(Stack, { Screen: () => null }),
    };
});

jest.mock('@/Database', () => ({
    Database: { isInitialized: jest.fn(() => true) },
}));

import { Database } from '@/Database';
import MainLayout from '../../app/main/_layout';
import { expandTree, findElementsByProp, findElementsOfType } from '../helpers/renderTree';

describe('MainLayout', () => {
    it('sends the user back to the gate while the database is closed', () => {
        jest.mocked(Database.isInitialized).mockReturnValue(false);

        const element = expandTree(MainLayout());

        expect(findElementsOfType(element, 'mock-redirect')).toHaveLength(1);
        expect(findElementsByProp(element, 'href', '/')).not.toHaveLength(0);
        expect(findElementsOfType(element, 'mock-stack')).toHaveLength(0);
    });

    it('renders the main stack once the database answers', () => {
        jest.mocked(Database.isInitialized).mockReturnValue(true);

        const element = expandTree(MainLayout());

        expect(findElementsOfType(element, 'mock-stack')).toHaveLength(1);
        expect(findElementsOfType(element, 'mock-redirect')).toHaveLength(0);
    });
});
