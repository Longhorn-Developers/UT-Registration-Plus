import type { Course } from '@shared/types/Course';

/**
 * Represents a collection of user schedule messages.
 */
export interface UserScheduleMessages {
    /**
     * Add a course to a schedule
     *
     * @param data - The schedule id and course to add
     */
    addCourse: (data: { scheduleId: string; course: Course; hasColor?: boolean }) => void;

    /**
     * Proxies a fetch request through the background script, since content scripts
     * cannot make cross-origin requests directly.
     *
     * @param data - The URL to fetch, HTTP method, optional body, and desired response format.
     * @returns The response body as a string, or null if the fetch failed.
     */
    fetchFromUrl: (data: { url: string; method: string; body?: string; response: 'json' | 'text' }) => string | null;

    /**
     * Remove a course from a schedule
     *
     * @param data - The schedule id and course to remove
     */
    removeCourse: (data: { scheduleId: string; course: Course }) => void;

    /**
     * Clears all courses from a schedule
     *
     * @param data - The id of the schedule to clear
     */
    clearCourses: (data: { scheduleId: string }) => void;

    /**
     * Switches the active schedule to the one specified
     *
     * @param data - The id of the schedule to switch to
     */
    switchSchedule: (data: { scheduleId: string }) => void;

    /**
     * Creates a new schedule with the specified name
     *
     * @param data - The name of the schedule to create
     * @returns Undefined if successful, otherwise an error message
     */
    createSchedule: (data: { scheduleName: string }) => string | undefined;

    /**
     * Deletes a schedule with the specified name
     *
     * @param data - The id of the schedule to delete
     * @returns Undefined if successful, otherwise an error message
     */
    deleteSchedule: (data: { scheduleId: string }) => string | undefined;

    /**
     * Renames a schedule with the specified name
     *
     * @param data - The id of the schedule to rename and the new name
     * @returns Undefined if successful, otherwise an error message
     */
    renameSchedule: (data: { scheduleId: string; newName: string }) => string | undefined;

    /**
     * Checks whether the user is logged in to the UT Registrar.
     * Opens a login tab if not authenticated.
     *
     * @returns true if the user is logged in, false otherwise
     */
    validateLoginStatus: () => boolean;

    /**
     * Exports the current schedule to a JSON file for backing up and sharing
     *
     * @param data - Id of schedule that will be exported
     * @returns
     */
    exportSchedule: (data: { scheduleId: string }) => string | undefined;

    /**
     * Toggles whether a course is hidden in the calendar view
     *
     * @param data - The schedule id and unique id of the course to toggle
     */
    toggleCourseVisibility: (data: { scheduleId: string; uniqueId: number }) => void;
}
