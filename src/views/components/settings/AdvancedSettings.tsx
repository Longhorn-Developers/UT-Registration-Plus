import { Switch } from '@headlessui/react';
import { OptionsStore } from '@shared/storage/OptionsStore';
import MIMEType from '@shared/types/MIMEType';
import type { ScheduleSyncProblem } from '@shared/types/ScheduleSync';
import type { ThemeName } from '@shared/types/Theme';
import { themeLabels, themes } from '@shared/types/Theme';
import type { UserSchedule } from '@shared/types/UserSchedule';
import { handleExportJson } from '@views/components/calendar/utils';
import { Button } from '@views/components/common/Button';
import Divider from '@views/components/common/Divider';
import SwitchButton from '@views/components/common/SwitchButton';
import Text from '@views/components/common/Text/Text';
import clsx from 'clsx';
import type React from 'react';
import TrashIcon from '~icons/ph/trash';

import FileUpload from '../common/FileUpload';
import { DISPLAY_PREVIEWS, PREVIEW_SECTION_DIV_CLASSNAME } from './constants';
import Preview from './Preview';

interface AdvancedSettingsProps {
    highlightConflicts: boolean;
    loadAllCourses: boolean;
    increaseScheduleLimit: boolean;
    calendarNewTab: boolean;
    scheduleSync: boolean;
    scheduleSyncProblem: ScheduleSyncProblem;
    enableReducedMotion: boolean;
    enableDataRefreshing: boolean;
    enableCourseStatusChips: boolean;
    enableThemesBeta: boolean;
    theme: ThemeName;
    activeSchedule: UserSchedule;
    handleEraseAll: () => void;
    handleImportClick: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
}

function BetaChip() {
    return (
        <span className='mx-2 border border-ut-burntorange rounded px-2 py-0.5 text-xs text-ut-burntorange font-medium'>
            BETA
        </span>
    );
}

function ThemePicker({ theme }: { theme: ThemeName }) {
    return (
        <div className='flex gap-2'>
            {themes.map(option => (
                <Button
                    key={option}
                    variant={option === theme ? 'filled' : 'outline'}
                    color='ut-burntorange'
                    size='small'
                    onClick={() => void OptionsStore.set('theme', option)}
                >
                    {themeLabels[option]}
                </Button>
            ))}
        </div>
    );
}

/**
 * Settings section component for advanced settings
 */
export const AdvancedSettings: React.FC<AdvancedSettingsProps> = ({
    highlightConflicts,
    loadAllCourses,
    increaseScheduleLimit,
    calendarNewTab,
    scheduleSync,
    scheduleSyncProblem,
    enableReducedMotion,
    enableDataRefreshing,
    enableCourseStatusChips,
    enableThemesBeta,
    theme,
    activeSchedule,
    handleEraseAll,
    handleImportClick,
}) => (
    <section className='mb-8'>
        <h2 className='mb-4 text-xl text-content font-semibold'>ADVANCED SETTINGS</h2>
        <div className='flex space-x-4'>
            <div className={PREVIEW_SECTION_DIV_CLASSNAME}>
                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Theme
                            <BetaChip />
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Try out dark mode and other color themes for the extension.
                        </p>
                    </div>
                    <ThemePicker theme={theme} />
                </div>

                <Divider size='auto' orientation='horizontal' />

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Enable Course Refresh
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Show a refresh button in the calendar to update course info from UT&apos;s site.
                        </p>
                    </div>
                    <SwitchButton
                        isChecked={enableDataRefreshing}
                        onChange={() => {
                            void OptionsStore.set('enableDataRefreshing', !enableDataRefreshing);
                        }}
                    />
                </div>

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Course Status Indicators
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Show waitlisted, cancelled, and closed status on courses.
                        </p>
                    </div>
                    <SwitchButton
                        isChecked={enableCourseStatusChips}
                        onChange={() => {
                            void OptionsStore.set('enableCourseStatusChips', !enableCourseStatusChips);
                        }}
                    />
                </div>

                <Divider size='auto' orientation='horizontal' />

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Course Conflict Highlight
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Adds a red strikethrough to courses that have conflicting times.
                        </p>
                    </div>
                    <SwitchButton
                        isChecked={highlightConflicts}
                        onChange={() => {
                            void OptionsStore.set('enableHighlightConflicts', !highlightConflicts);
                        }}
                    />
                </div>

                <Divider size='auto' orientation='horizontal' />

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Load Courses Automatically on Scroll
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Loads all courses in the Course Schedule site by scrolling, instead of using next/prev page
                            buttons.
                        </p>
                    </div>
                    <SwitchButton
                        isChecked={loadAllCourses}
                        onChange={() => {
                            void OptionsStore.set('enableScrollToLoad', !loadAllCourses);
                        }}
                    />
                </div>

                <Divider size='auto' orientation='horizontal' />

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Always Open Calendar in New Tab
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Always opens the calendar view in a new tab when navigating to the calendar page. May
                            prevent issues where the calendar refuses to open.
                        </p>
                    </div>
                    <SwitchButton
                        isChecked={calendarNewTab}
                        onChange={() => {
                            void OptionsStore.set('alwaysOpenCalendarInNewTab', !calendarNewTab);
                        }}
                    />
                </div>

                <Divider size='auto' orientation='horizontal' />

                <Switch.Group as='div' className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        {/* A Switch.Label, so screen readers announce what the switch controls. It has to come from
                            here: Headless UI's Switch overwrites an aria-labelledby passed to it as a prop. */}
                        <Switch.Label
                            passive
                            as={Text}
                            variant='h4'
                            className='text-ut-burntorange dark:text-content font-semibold'
                        >
                            Sync Schedules
                        </Switch.Label>
                        <p className='text-sm text-content-muted'>
                            Keeps your schedules and custom blocks the same on every computer where you're signed in to
                            Chrome with sync turned on.
                        </p>
                        {scheduleSync && scheduleSyncProblem === 'storage-full' && (
                            <p className='mt-1 text-sm text-theme-red'>
                                Your schedules are too big to sync them all. Deleting schedules you don't need frees up
                                space.
                            </p>
                        )}
                    </div>
                    <SwitchButton
                        controlled
                        isChecked={scheduleSync}
                        onChange={async checked => {
                            try {
                                await OptionsStore.set('enableScheduleSync', checked);
                            } catch {
                                alert('Could not save Sync Schedules. Please try again.');
                            }
                        }}
                    />
                </Switch.Group>

                <Divider size='auto' orientation='horizontal' />

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Allow more than 10 schedules
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Allow bypassing the 10-schedule limit. Intended for advisors or staff who need to create
                            many schedules on behalf of students.
                        </p>
                    </div>
                    <SwitchButton
                        isChecked={increaseScheduleLimit}
                        onChange={() => {
                            void OptionsStore.set('allowMoreSchedules', !increaseScheduleLimit);
                        }}
                    />
                </div>

                <Divider size='auto' orientation='horizontal' />

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Reduced Motion
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Disable animations and transitions for users who prefer reduced motion.
                        </p>
                    </div>
                    <SwitchButton
                        isChecked={enableReducedMotion}
                        onChange={() => {
                            void OptionsStore.set('enableReducedMotion', !enableReducedMotion);
                        }}
                    />
                </div>

                <Divider size='auto' orientation='horizontal' />

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Export Current Schedule
                        </Text>
                        <p className='text-sm text-content-muted'>Backup your active schedule to a portable file</p>
                    </div>
                    <Button
                        variant='outline'
                        color='ut-burntorange'
                        onClick={() => handleExportJson(activeSchedule.id)}
                    >
                        Export
                    </Button>
                </div>

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Import Schedule
                        </Text>
                        <p className='text-sm text-content-muted'>Import from a schedule file</p>
                    </div>
                    <FileUpload
                        variant='outline'
                        color='ut-burntorange'
                        onChange={handleImportClick}
                        accept={MIMEType.JSON}
                    >
                        Import
                    </FileUpload>
                </div>

                <Divider size='auto' orientation='horizontal' />

                <div className='flex items-center justify-between'>
                    <div className='max-w-xs'>
                        <Text variant='h4' className='text-ut-burntorange dark:text-content font-semibold'>
                            Reset All Data
                        </Text>
                        <p className='text-sm text-content-muted'>
                            Erases all schedules, courses, and custom blocks you have, here and, if Sync Schedules is
                            on, on your other synced computers.
                        </p>
                    </div>
                    <Button variant='outline' color='theme-red' icon={TrashIcon} onClick={handleEraseAll}>
                        Erase All
                    </Button>
                </div>
            </div>
            {DISPLAY_PREVIEWS && (
                <Preview>
                    <Text
                        variant='h2-course'
                        className={clsx('text-center text-theme-red font-normal', {
                            'line-through': highlightConflicts,
                        })}
                    >
                        01234 MWF 10:00 AM - 11:00 AM UTC 1.234
                    </Text>
                </Preview>
            )}
        </div>
    </section>
);
