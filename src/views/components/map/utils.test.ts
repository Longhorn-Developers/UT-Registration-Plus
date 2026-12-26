import { describe, expect, it } from 'vitest';

import { getDismissalTime } from './utils';

describe('getDismissalTime', () => {
    it('ends hour-long classes 10 minutes early', () => {
        expect(getDismissalTime(600, 660)).toBe(650); // 10:00-11:00 ends at 10:50
    });

    it('ends longer classes 15 minutes early', () => {
        expect(getDismissalTime(570, 660)).toBe(645); // 9:30-11:00 ends at 10:45
        expect(getDismissalTime(600, 720)).toBe(705); // 10:00-12:00 ends at 11:45
    });
});
