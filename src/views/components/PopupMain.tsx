import splashText from '@assets/insideJokes';
import createSchedule from '@pages/background/lib/createSchedule';
import { background } from '@shared/messages';
import { OptionsStore } from '@shared/storage/OptionsStore';
import { UserScheduleStore } from '@shared/storage/UserScheduleStore';
import Divider from '@views/components/common/Divider';
import Text from '@views/components/common/Text/Text';
import { useEnforceScheduleLimit } from '@views/hooks/useEnforceScheduleLimit';
import useReportIssueDialog from '@views/hooks/useReportIssueDialog';
import useSchedules, { getActiveSchedule, replaceSchedule, switchSchedule } from '@views/hooks/useSchedules';
import clsx from 'clsx';
import type { JSX } from 'react';
import { useEffect, useState } from 'react';
import CalendarDotsFillIcon from '~icons/ph/calendar-dots-fill';
import FlagIcon from '~icons/ph/flag';
import GearSixIcon from '~icons/ph/gear-six';
import PlusIcon from '~icons/ph/plus';
import TrashIcon from '~icons/ph/trash';

import { Button } from './common/Button';
import CourseStatus from './common/CourseStatus';
import { SmallLogo } from './common/LogoIcon';
import PopupCourseBlock from './common/PopupCourseBlock';
import PopupScheduleCard from './common/PopupScheduleCard';
import { SortableList } from './common/SortableList';

/**
 * Renders the main popup component.
 * This component displays the main schedule, courses, and options buttons.
 */
export default function PopupMain(): JSX.Element {
    const enableCourseStatusChips = OptionsStore.useStore(store => store.enableCourseStatusChips);
    // const [enableDataRefreshing, setEnableDataRefreshing] = useState<boolean>(false);

    const [activeSchedule, schedules] = useSchedules();

    // const [isRefreshing, setIsRefreshing] = useState(false);
    const [funny, setFunny] = useState<string>('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [isCollapsed, setIsCollapsed] = useState(false);
    const showReportIssueDialog = useReportIssueDialog();

    const handleScheduleClick = (scheduleId: string) => {
        setIsCollapsed(scheduleId === activeSchedule.id && !isCollapsed);
        switchSchedule(scheduleId);
    };

    const enforceScheduleLimit = useEnforceScheduleLimit();
    const handleAddSchedule = () => {
        if (enforceScheduleLimit()) {
            createSchedule('New Schedule');
        }
    };

    // biome-ignore lint/correctness/useExhaustiveDependencies: Generate a new splash text every time the active schedule changes
    useEffect(() => {
        setFunny(prevFunny => {
            // Ensure that the next splash text is not the same as the previous one
            const splashTextWithoutCurrent = splashText.filter(text => text !== prevFunny);
            const randomIndex = Math.floor(Math.random() * splashTextWithoutCurrent.length);

            return (
                splashTextWithoutCurrent[randomIndex] ??
                'If you are seeing this, something has gone horribly wrong behind the scenes.'
            );
        });

        // Generate a new splash text every time the active schedule changes
    }, [activeSchedule.id]);

    const handleOpenOptions = async () => {
        try {
            await background.switchToSettingsTab();
            window.close();
        } catch (error) {
            console.error('Failed to open the settings page', error);
        }
    };

    const handleCalendarOpenOnClick = async () => {
        await background.switchToCalendarTab({});
        window.close();
    };

    return (
        <div className='h-screen max-h-full flex flex-col bg-surface-raised'>
            <div className='px-spacing-6 py-spacing-5'>
                <div className='flex items-center justify-between bg-surface-raised'>
                    <SmallLogo />
                    <div className='flex items-center gap-1.5'>
                        <Button
                            variant='filled'
                            size='small'
                            color='ut-burntorange'
                            onClick={handleCalendarOpenOnClick}
                            icon={CalendarDotsFillIcon}
                        >
                            Calendar
                        </Button>
                        <Button
                            variant='minimal'
                            size='small'
                            color='ut-black'
                            icon={FlagIcon}
                            title='Send feedback'
                            className='!text-content-muted'
                            onClick={showReportIssueDialog}
                        />
                        <Button
                            variant='minimal'
                            size='small'
                            color='ut-black'
                            className='!text-content-muted'
                            onClick={handleOpenOptions}
                            icon={GearSixIcon}
                        />
                    </div>
                </div>
            </div>
            <Divider className='bg-divider/50' orientation='horizontal' size='100%' />
            <div
                style={{ scrollbarGutter: 'stable' }}
                className={clsx(
                    'flex flex-1 flex-col gap-spacing-4 overflow-y-scroll py-spacing-5 pl-spacing-6',
                    // Chrome's 14px scrollbar (ExtensionRoot.module.scss) plus 6px matches the left padding.
                    // Firefox ignores that scrollbar style and macOS overlay scrollbars take no space, so it gets the full padding.
                    __BROWSER__ === 'firefox' ? 'pr-spacing-6' : 'pr-[6px]'
                )}
            >
                <div className='flex items-center justify-between'>
                    <Text variant='h3' className='text-content'>
                        MY SCHEDULES ({schedules.length})
                    </Text>
                    <div className='flex gap-spacing-2'>
                        <Button
                            variant={isDeleting ? 'outline' : 'minimal'}
                            color={isDeleting ? 'theme-red' : 'theme-black'}
                            title='Delete schedules'
                            onClick={() => setIsDeleting(!isDeleting)}
                            icon={TrashIcon}
                        />
                        <Button
                            variant='minimal'
                            color='theme-black'
                            title='Add schedule'
                            onClick={handleAddSchedule}
                            icon={PlusIcon}
                        />
                    </div>
                </div>
                <SortableList
                    className='gap-spacing-4'
                    draggables={schedules}
                    onChange={reordered => {
                        const activeSchedule = getActiveSchedule();
                        const activeIndex = reordered.findIndex(s => s.id === activeSchedule.id);

                        UserScheduleStore.set({ schedules: reordered, activeIndex });
                    }}
                    renderItem={schedule => (
                        <PopupScheduleCard
                            schedule={schedule}
                            isActive={schedule.id === activeSchedule.id}
                            isDeleting={isDeleting}
                            onClick={() => handleScheduleClick(schedule.id)}
                        >
                            {!isDeleting &&
                                !isCollapsed &&
                                schedule.id === activeSchedule.id &&
                                (activeSchedule.courses.length > 0 ? (
                                    <SortableList
                                        className='gap-spacing-4'
                                        draggables={activeSchedule.courses.map(course => ({
                                            id: course.uniqueId,
                                            course,
                                        }))}
                                        onChange={reordered => {
                                            activeSchedule.courses = reordered.map(({ course }) => course);
                                            replaceSchedule(getActiveSchedule(), activeSchedule);
                                        }}
                                        renderItem={({ id, course }) => (
                                            <PopupCourseBlock key={id} course={course} colors={course.colors} />
                                        )}
                                    />
                                ) : (
                                    <div className='max-w-64 flex flex-col items-center self-center gap-1.25 px-2 py-2 chromatic-ignore'>
                                        <Text variant='p' className='text-center text-ut-gray !font-normal'>
                                            {funny}
                                        </Text>
                                        <Text variant='small' className='text-center text-content'>
                                            (No courses added)
                                        </Text>
                                    </div>
                                ))}
                        </PopupScheduleCard>
                    )}
                />
            </div>
            <div className='w-full flex flex-col items-center gap-1.25 px-spacing-6 py-spacing-5'>
                <div className='flex gap-spacing-6'>
                    {enableCourseStatusChips && (
                        <>
                            <CourseStatus status='WAITLISTED' size='small' />
                            <CourseStatus status='CLOSED' size='small' />
                            <CourseStatus status='CANCELLED' size='small' />
                        </>
                    )}
                </div>
                {/* {enableDataRefreshing && (
                    <div className='inline-flex items-center self-center gap-1'> */}
                {/* <Text variant='mini' className='text-ut-gray !font-normal'>
                            LAST UPDATED: {getUpdatedAtDateTimeString(activeSchedule.updatedAt)}
                        </Text> */}
                {/* <button
                        className='h-4 w-4 bg-transparent p-0 btn'
                        onClick={() => {
                            setIsRefreshing(true);
                        }}
                    >
                        <RefreshIcon
                            className={clsx('h-4 w-4 text-ut-black animate-duration-800', {
                                'animate-spin': isRefreshing,
                            })}
                        />
                    </button> */}
                {/* </div>
                )} */}
            </div>
        </div>
    );
}
