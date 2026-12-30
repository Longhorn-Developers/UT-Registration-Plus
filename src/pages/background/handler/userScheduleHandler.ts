import type { MessageHandler } from '@chrome-extension-toolkit';
import addCourse from '@pages/background/lib/addCourse';
import clearCourses from '@pages/background/lib/clearCourses';
import createSchedule from '@pages/background/lib/createSchedule';
import deleteSchedule from '@pages/background/lib/deleteSchedule';
import exportSchedule from '@pages/background/lib/exportSchedule';
import removeCourse from '@pages/background/lib/removeCourse';
import renameSchedule from '@pages/background/lib/renameSchedule';
import { changeSchedule, redoScheduleChange, undoScheduleChange } from '@pages/background/lib/scheduleHistory';
import switchSchedule from '@pages/background/lib/switchSchedule';
import type { UserScheduleMessages } from '@shared/messages/UserScheduleMessages';
import { Course } from '@shared/types/Course';
import { validateLoginStatus } from '@shared/util/checkLoginStatus';

const userScheduleHandler: MessageHandler<UserScheduleMessages> = {
    // Adding and removing courses can be undone. Courses added by importing or migrating a schedule don't go through
    // here, so they can't be.
    async addCourse({ data, sendResponse }) {
        await changeSchedule(async () => {
            const course = new Course(data.course);
            const index = await addCourse(data.scheduleId, course, data.hasColor ?? false);
            return { type: 'add', scheduleId: data.scheduleId, course, index };
        });
        sendResponse();
    },
    async removeCourse({ data, sendResponse }) {
        await changeSchedule(async () => {
            const removed = await removeCourse(data.scheduleId, new Course(data.course));
            return removed && { type: 'remove', scheduleId: data.scheduleId, ...removed };
        });
        sendResponse();
    },
    // Answer even when it fails, so the page can say so rather than wait
    undoScheduleChange({ data, sendResponse }) {
        undoScheduleChange(data.changeId).then(
            change => sendResponse({ data: change }),
            (error: unknown) => sendResponse({ error: error instanceof Error ? error.message : String(error) })
        );
    },
    redoScheduleChange({ data, sendResponse }) {
        redoScheduleChange(data.changeId).then(
            change => sendResponse({ data: change }),
            (error: unknown) => sendResponse({ error: error instanceof Error ? error.message : String(error) })
        );
    },
    clearCourses({ data, sendResponse }) {
        clearCourses(data.scheduleId).then(sendResponse);
    },
    switchSchedule({ data, sendResponse }) {
        switchSchedule(data.scheduleId).then(sendResponse);
    },
    createSchedule({ data, sendResponse }) {
        createSchedule(data.scheduleName).then(sendResponse);
    },
    deleteSchedule({ data, sendResponse }) {
        deleteSchedule(data.scheduleId).then(sendResponse);
    },
    renameSchedule({ data, sendResponse }) {
        renameSchedule(data.scheduleId, data.newName).then(sendResponse);
    },
    // Fetch proxy for content scripts that cannot make cross-origin requests.
    fetchFromUrl({ data: { url, method, body, response }, sendResponse }) {
        fetch(url, {
            method,
            body,
        })
            .then(res => (response === 'json' ? res.json() : res.text()))
            .then(sendResponse)
            .catch(error => {
                console.error('Failed to fetch ' + url, error);
                sendResponse(null);
            });
    },
    validateLoginStatus({ sendResponse }) {
        validateLoginStatus().then(sendResponse);
    },
    exportSchedule({ data, sendResponse }) {
        exportSchedule(data.scheduleId).then(sendResponse);
    },
};

export default userScheduleHandler;
