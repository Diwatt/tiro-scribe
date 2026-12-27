/**
 * Minimal element-tree helpers for screen tests: expand the local stateless
 * components (hooks-based containers are skipped, their props still walked),
 * collect their texts and find the elements a test needs to inspect or press.
 */

const SKIPPED_COMPONENTS = new Set(['ScreenFrame']);
const OPAQUE_PROPS = new Set(['style']);

export interface FoundElement {
    type?: unknown;
    props: Record<string, unknown>;
}

const isNode = (value: unknown): boolean =>
    Array.isArray(value) || (typeof value === 'object' && value !== null && 'type' in value);

/** Expands every local function component, keeping its original props under the same element. */
export const expandTree = (node: unknown): unknown => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return node;
    }
    if (Array.isArray(node)) {
        return node.map(expandTree);
    }
    if (!('type' in node)) {
        return node;
    }
    const element = node as { type?: unknown; props?: Record<string, unknown> };
    const props = element.props ?? {};
    if (typeof element.type === 'function') {
        const name = (element.type as { name?: string }).name ?? '';
        const isClassComponent =
            (element.type as { prototype?: { isReactComponent?: unknown } }).prototype?.isReactComponent !== undefined;
        if (!SKIPPED_COMPONENTS.has(name) && !isClassComponent) {
            const rendered = expandTree((element.type as (componentProps: Record<string, unknown>) => unknown)(props));

            return { type: element.type, props: { ...props, children: undefined, rendered } };
        }
    }
    const expandedProps: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props)) {
        expandedProps[key] = OPAQUE_PROPS.has(key) || !isNode(value) ? value : expandTree(value);
    }

    return { ...element, props: expandedProps };
};

export const collectText = (node: unknown, found: string[] = []): string[] => {
    if (typeof node === 'string' || typeof node === 'number') {
        found.push(String(node));

        return found;
    }
    if (node === null || node === undefined || typeof node !== 'object') {
        return found;
    }
    if (Array.isArray(node)) {
        for (const child of node) {
            collectText(child, found);
        }

        return found;
    }
    const props = (node as { props?: Record<string, unknown> }).props ?? {};
    for (const key of ['label', 'title', 'subtitle', 'body', 'text', 'placeholder', 'backLabel']) {
        if (typeof props[key] === 'string') {
            found.push(props[key] as string);
        }
    }
    for (const [key, value] of Object.entries(props)) {
        if (OPAQUE_PROPS.has(key)) {
            continue;
        }
        if (key === 'children' || typeof value === 'object') {
            collectText(value, found);
        }
    }

    return found;
};

export const findElements = (
    node: unknown,
    predicate: (props: Record<string, unknown>, type?: unknown) => boolean,
    found: FoundElement[] = [],
): FoundElement[] => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return found;
    }
    if (Array.isArray(node)) {
        for (const child of node) {
            findElements(child, predicate, found);
        }

        return found;
    }
    const element = node as { type?: unknown; props?: Record<string, unknown> };
    const props = element.props ?? {};
    if (predicate(props, element.type)) {
        found.push({ type: element.type, props });
    }
    for (const [key, value] of Object.entries(props)) {
        if (OPAQUE_PROPS.has(key) || !isNode(value)) {
            continue;
        }
        findElements(value, predicate, found);
    }

    return found;
};

export const findElementsByProp = (node: unknown, prop: string, expected: unknown): FoundElement[] =>
    findElements(node, (props) => props[prop] === expected);

export const findElementsOfType = (node: unknown, type: string): FoundElement[] =>
    findElements(node, (_props, elementType) => elementType === type);
