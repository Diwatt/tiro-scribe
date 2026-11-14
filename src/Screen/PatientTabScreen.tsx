import type React from 'react';
import { useState } from 'react';
import { PatientListScreen } from './Patient/PatientListScreen';

/** Patients tab. No patient data layer exists yet, so the list shows its empty state. */
export function PatientTabScreen(): React.JSX.Element {
    const [query, setQuery] = useState('');

    return <PatientListScreen patients={[]} query={query} onQueryChange={setQuery} />;
}
