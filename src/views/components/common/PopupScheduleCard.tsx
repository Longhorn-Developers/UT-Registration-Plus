import type { UserSchedule } from '@shared/types/UserSchedule';
import useDeleteSchedule from '@views/hooks/useDeleteSchedule';
import clsx from 'clsx';
import type { JSX, ReactNode } from 'react';
import CaretDownFillIcon from '~icons/ph/caret-down-fill';
import CaretUpFillIcon from '~icons/ph/caret-up-fill';
import DotsSixVerticalIcon from '~icons/ph/dots-six-vertical';
import TrashIcon from '~icons/ph/trash';

import { Button } from './Button';
import ScheduleTotalHoursAndCourses from './ScheduleTotalHoursAndCourses';
import { SortableListDragHandle } from './SortableListDragHandle';

const DOUBLE_CLICK_DELAY_MS = 250;

/**
 * Props for PopupScheduleCard
 */
export interface PopupScheduleCardProps {
    schedule: UserSchedule;
    isActive: boolean;
    isDeleting: boolean;
    onClick: () => void;
    children?: ReactNode;
}

/**
 * A schedule in the popup's schedule list.
 *
 * @param schedule - The schedule to show.
 * @param isActive - Whether the schedule is the active schedule.
 * @param isDeleting - Whether to show a delete button instead of switching to the schedule.
 * @param onClick - Called when the schedule is clicked.
 * @param children - The expanded content, shown below the schedule.
 * @returns The rendered PopupScheduleCard component.
 */
export default function PopupScheduleCard({
    schedule,
    isActive,
    isDeleting,
    onClick,
    children,
}: PopupScheduleCardProps): JSX.Element {
    const deleteSchedule = useDeleteSchedule();
    const CaretIcon = children ? CaretUpFillIcon : CaretDownFillIcon;

    return (
        <div>
            <div
                className={clsx(
                    'flex items-center rounded border',
                    isActive && !isDeleting ? 'border-black/10 bg-[#FFF5E5]' : 'border-divider',
                    children && 'rounded-b-none',
                    !isActive && !isDeleting && 'hover:bg-[#FFF5E5]'
                )}
            >
                <SortableListDragHandle className='flex cursor-move items-center self-stretch border-r border-divider px-spacing-3'>
                    <DotsSixVerticalIcon className='h-6 w-6 -mx-1.75 text-theme-black/15' />
                </SortableListDragHandle>
                <button
                    type='button'
                    disabled={isDeleting}
                    className={clsx(
                        'flex flex-1 min-w-0 items-center gap-spacing-4 bg-transparent py-spacing-4 pl-spacing-3 text-left',
                        isDeleting ? 'pr-spacing-4' : 'pr-spacing-5'
                    )}
                    onClick={e => {
                        if (e.detail > 1) return;
                        setTimeout(onClick, e.detail === 0 ? 0 : DOUBLE_CLICK_DELAY_MS);
                    }}
                >
                    <ScheduleTotalHoursAndCourses
                        scheduleId={schedule.id}
                        scheduleName={schedule.name}
                        totalHours={schedule.hours}
                        totalCourses={schedule.courses.length}
                        size='small'
                    />
                    {!isDeleting && <CaretIcon className='h-6 w-6 shrink-0 text-ut-burntorange' />}
                </button>
                {isDeleting && (
                    <Button
                        variant='minimal'
                        color='theme-red'
                        icon={TrashIcon}
                        title='Delete schedule'
                        className='mr-spacing-5'
                        onClick={() => deleteSchedule(schedule)}
                    />
                )}
            </div>
            {children && (
                <div className='flex flex-col rounded-b border border-t-0 border-divider p-spacing-3'>{children}</div>
            )}
        </div>
    );
}
