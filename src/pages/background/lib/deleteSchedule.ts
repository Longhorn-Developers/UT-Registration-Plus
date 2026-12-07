import { OptionsStore } from '@shared/storage/OptionsStore';
import { ScheduleSyncStore } from '@shared/storage/ScheduleSyncStore';
import { UserScheduleStore } from '@shared/storage/UserScheduleStore';

import createSchedule from './createSchedule';
import { deleteAllCustomBlocks, deleteScheduleCustomBlocks } from './customBlocks';

/**
 * Deletes a schedule with the specified name.
 *
 * @param scheduleId - The id of the schedule to delete.
 * @returns A promise that resolves to a string if there is an error, or undefined if the schedule is deleted successfully.
 */
export default async function deleteSchedule(scheduleId: string): Promise<string | undefined> {
    const [schedules, activeIndex] = await Promise.all([
        UserScheduleStore.get('schedules'),
        UserScheduleStore.get('activeIndex'),
    ]);

    const scheduleIndex = schedules.findIndex(schedule => schedule.id === scheduleId);
    if (scheduleIndex === -1) {
        throw new Error(`Schedule ${scheduleId} does not exist`);
    }

    // replaced the in-place splice function
    const nextSchedules = schedules.filter((_, index) => index !== scheduleIndex);
    await deleteScheduleCustomBlocks(scheduleId);
    let newActiveIndex = activeIndex;
    if (scheduleIndex < activeIndex) {
        newActiveIndex = activeIndex - 1;
    } else if (activeIndex >= nextSchedules.length) {
        newActiveIndex = Math.max(0, nextSchedules.length - 1);
    }
    await UserScheduleStore.set({ schedules: nextSchedules, activeIndex: newActiveIndex });

    // By invariant, there must always be at least one schedule
    // hah. algos - derek
    if (nextSchedules.length === 0) {
        await createSchedule('Schedule 1');
    }

    return undefined;
}

/**
 * Deletes all schedules.
 *
 * @returns A promise that resolves when all schedules are deleted
 */
export async function deleteAllSchedules(): Promise<void> {
    // Only with syncing on, so this never erases a computer the user isn't syncing with, and before the schedules
    // go, so one this computer never downloaded doesn't arrive on the next sync
    if (await OptionsStore.get('enableScheduleSync')) {
        // Imported here, so the pages that delete schedules don't carry the sync itself
        const { clearSyncedSchedules } = await import('./scheduleSync');
        await clearSyncedSchedules();
    } else {
        // Rejoin from the cloud after a local reset. The old baseline would turn missing schedules into deletions.
        await ScheduleSyncStore.set({ state: null, problem: null });
    }
    await deleteAllCustomBlocks();
    await UserScheduleStore.set('schedules', []);
    await UserScheduleStore.set('activeIndex', 0);
    await createSchedule('Schedule 1');
}
