import { describe, expect, it } from 'vitest';

import { resolveCourseBuilding } from './utils';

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
