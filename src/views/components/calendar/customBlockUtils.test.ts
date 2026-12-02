import { describe, expect, it } from 'vitest';

import {
    adjustEndTime,
    formatBlockTime,
    isBlockTimeInRange,
    minuteAtPosition,
    parseBlockTime,
    resolveBlockTime,
} from './customBlockUtils';

describe('parseBlockTime', () => {
    it('parses 12-hour and 24-hour times, rounding to 15 minutes', () => {
        expect(parseBlockTime('8:00am')).toBe(480);
        expect(parseBlockTime('1:15 PM')).toBe(795);
        expect(parseBlockTime('13:07')).toBe(780);
    });

    it('rejects malformed times', () => {
        expect(parseBlockTime('')).toBeNull();
        expect(parseBlockTime('13:00pm')).toBeNull();
        expect(parseBlockTime('830')).toBeNull();
        expect(parseBlockTime('24')).toBeNull();
        expect(parseBlockTime('9:30x')).toBeNull();
        expect(parseBlockTime('9m')).toBeNull();
    });

    it('parses a bare hour as a 24-hour time', () => {
        expect(parseBlockTime('8')).toBe(480);
        expect(parseBlockTime('9')).toBe(540);
        expect(parseBlockTime('13')).toBe(780);
    });

    it('parses a or p without the m, and mixed-case periods', () => {
        expect(parseBlockTime('9:30a')).toBe(570);
        expect(parseBlockTime('9:30p')).toBe(1290);
        expect(parseBlockTime('9p')).toBe(1260);
        expect(parseBlockTime('9:30 A')).toBe(570);
        expect(parseBlockTime('12a')).toBe(0);
        expect(parseBlockTime('11:00 Am')).toBe(660);
        expect(parseBlockTime('11:00 aM')).toBe(660);
    });

    it('parses hours with am or pm and no minutes, in any case', () => {
        expect(parseBlockTime('5am')).toBe(300);
        expect(parseBlockTime('9AM')).toBe(540);
        expect(parseBlockTime('9Pm')).toBe(1260);
        expect(parseBlockTime('12pm')).toBe(720);
    });

    describe('time format regex', () => {
        it.each([
            ['5:00am', 300],
            ['5:00a', 300],
            ['5am', 300],
            ['5', 300],
            ['5:00', 300],
            ['  9:30am  ', 570],
            ['9 am', 540],
            ['9:30 pm', 1290],
            ['12:30am', 30],
            ['12:30pm', 750],
            ['0', 0],
            ['23:59', 1425],
        ])('accepts %j', (input, expected) => {
            expect(parseBlockTime(input)).toBe(expected);
        });

        it.each([
            '9:5', // minutes must be two digits
            '9:60', // minutes must be 00-59
            '5 :00', // no space before the colon
            '9:30 a m', // period can't be split
            '9:30amx', // no trailing characters
            '9:30pmm',
            'am', // hour is required
            ':30',
            '-5',
            '123',
            '0am', // 12-hour times start at 1
            '13am',
            '5.30',
        ])('rejects %j', input => {
            expect(parseBlockTime(input)).toBeNull();
        });
    });

    it('does not clamp times outside the grid to its bounds', () => {
        expect(parseBlockTime('2:00am')).toBe(120);
        expect(parseBlockTime('11:00pm')).toBe(1380);
        expect(formatBlockTime(120)).toBe('2:00am');
    });
});

describe('adjustEndTime', () => {
    it('keeps an end time already after the start', () => {
        expect(adjustEndTime(480, 540)).toBe(540);
    });

    it('moves the end time an hour past a start at or after it', () => {
        expect(adjustEndTime(540, 540)).toBe(600);
        expect(adjustEndTime(600, 540)).toBe(660);
    });

    it('caps the adjusted end time at 11:45pm', () => {
        expect(adjustEndTime(1410, 600)).toBe(1425);
        expect(adjustEndTime(1410, 600, 1440)).toBe(1425);
    });

    it('caps the adjusted end time at the given max', () => {
        expect(adjustEndTime(1230, 540, 1260)).toBe(1260);
    });

    it('never moves the end time before the start', () => {
        expect(adjustEndTime(1260, 540, 1260)).toBe(1260);
        expect(adjustEndTime(1320, 540, 1260)).toBe(1320);
    });
});

describe('resolveBlockTime', () => {
    // Grid of 8am-9pm
    const min = 480;
    const max = 1260;

    it('caps times outside the grid to its bounds', () => {
        expect(resolveBlockTime('23', min, max)).toBe(1260);
        expect(resolveBlockTime('11pm', min, max)).toBe(1260);
        expect(resolveBlockTime('2:00am', min, max)).toBe(480);
        expect(resolveBlockTime('0', min, max)).toBe(480);
    });

    it('reads a time without am/pm as pm when the am reading is before the grid', () => {
        expect(resolveBlockTime('1', min, max)).toBe(780);
        expect(resolveBlockTime('7', min, max)).toBe(1140);
        expect(resolveBlockTime('9', min, max)).toBe(540);
        expect(resolveBlockTime('12', min, max)).toBe(720);
        expect(resolveBlockTime('1am', min, max)).toBe(480);
        expect(resolveBlockTime('0:53', min, max)).toBe(480);
    });

    it('reads a time without am/pm as the first reading after the given time', () => {
        expect(resolveBlockTime('6', min, max, 540)).toBe(1080);
        expect(resolveBlockTime('6:30', min, max, 540)).toBe(1110);
        expect(resolveBlockTime('11', min, max, 540)).toBe(660);
        expect(resolveBlockTime('9', min, max, 540)).toBe(1260);
        expect(resolveBlockTime('6am', min, max, 540)).toBe(480);
    });

    it('rejects malformed times', () => {
        expect(resolveBlockTime('', min, max)).toBeNull();
        expect(resolveBlockTime('9:30x', min, max, 540)).toBeNull();
    });
});

describe('isBlockTimeInRange', () => {
    it('accepts times within the grid bounds inclusive', () => {
        expect(isBlockTimeInRange(480, 480, 1260)).toBe(true);
        expect(isBlockTimeInRange(1260, 480, 1260)).toBe(true);
        expect(isBlockTimeInRange(465, 480, 1260)).toBe(false);
        expect(isBlockTimeInRange(1275, 480, 1260)).toBe(false);
    });

    it('follows a grid extended for early courses', () => {
        expect(isBlockTimeInRange(360, 360, 1260)).toBe(true);
        expect(isBlockTimeInRange(345, 360, 1260)).toBe(false);
    });
});

describe('minuteAtPosition', () => {
    it('snaps to the grid bounds rather than 8:00am – 9:00pm', () => {
        expect(minuteAtPosition(0, 900, 360, 1260)).toBe(360);
        expect(minuteAtPosition(900, 900, 360, 1320)).toBe(1320);
        expect(minuteAtPosition(-50, 900, 360, 1260)).toBe(360);
    });
});
