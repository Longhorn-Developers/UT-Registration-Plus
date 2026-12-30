import { describe, expect, it } from 'vitest';

import { getDismissalTime, resolveCourseBuilding } from './utils';

describe('getDismissalTime', () => {
    it('ends hour-long classes 10 minutes early', () => {
        expect(getDismissalTime(600, 660)).toBe(650); // 10:00-11:00 ends at 10:50
    });

    it('ends longer classes 15 minutes early', () => {
        expect(getDismissalTime(570, 660)).toBe(645); // 9:30-11:00 ends at 10:45
        expect(getDismissalTime(600, 720)).toBe(705); // 10:00-12:00 ends at 11:45
    });
});

describe('resolveCourseBuilding', () => {
    it('returns the map node ID of a building that has one', () => {
        expect(resolveCourseBuilding('GDC')).toBe('GDC');
    });

    it('ignores case and surrounding spaces', () => {
        expect(resolveCourseBuilding(' gdc ')).toBe('GDC');
    });

    it('returns null for a building that has no map node', () => {
        expect(resolveCourseBuilding('NOT A BUILDING')).toBeNull();
    });

    it('returns null when the building is missing', () => {
        expect(resolveCourseBuilding(undefined)).toBeNull();
        expect(resolveCourseBuilding('')).toBeNull();
    });

    it('returns null for a map node that is not a building', () => {
        expect(resolveCourseBuilding('speedway-24th')).toBeNull();
    });
});
