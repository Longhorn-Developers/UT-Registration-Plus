import { OptionsStore } from '@shared/storage/OptionsStore';
import type { UserSchedule } from '@shared/types/UserSchedule';
import clsx from 'clsx';
import type { JSX, ReactNode } from 'react';
import CaretDownFillIcon from '~icons/ph/caret-down-fill';
import DotsSixVerticalIcon from '~icons/ph/dots-six-vertical';

import ScheduleTotalHoursAndCourses from './ScheduleTotalHoursAndCourses';
import { SortableListDragHandle } from './SortableListDragHandle';

/**
 * Props for PopupScheduleCard
 */
export interface PopupScheduleCardProps {
    schedule: UserSchedule;
    isActive: boolean;
    isOpen: boolean;
    onClick: () => void;
    children: ReactNode;
}

/**
 * A schedule in the popup's schedule list.
 *
 * @param schedule - The schedule to show.
 * @param isActive - Whether the schedule is the active schedule.
 * @param isOpen - Whether the expanded content is shown.
 * @param onClick - Called when the schedule is clicked.
 * @param children - The expanded content, shown below the schedule.
 * @returns The rendered PopupScheduleCard component.
 */
export default function PopupScheduleCard({
    schedule,
    isActive,
    isOpen,
    onClick,
    children,
}: PopupScheduleCardProps): JSX.Element {
    const reducedMotion = OptionsStore.useStore(store => store.enableReducedMotion);

    return (
        <div
            className={clsx(
                'rounded border',
                isActive ? 'border-ut-burntorange' : 'border-divider hover:border-ut-burntorange/40'
            )}
        >
            <div className='flex items-center'>
                <SortableListDragHandle className='flex cursor-move items-center self-stretch border-r border-divider px-spacing-3'>
                    <DotsSixVerticalIcon className='h-6 w-6 -mx-1.75 text-theme-black/15' />
                </SortableListDragHandle>
                <button
                    type='button'
                    className='flex flex-1 min-w-0 items-center gap-spacing-4 bg-transparent py-spacing-4 pl-spacing-3 pr-spacing-5 text-left'
                    onClick={e => {
                        if (e.detail <= 1 || isActive) onClick();
                    }}
                >
                    <ScheduleTotalHoursAndCourses
                        scheduleId={schedule.id}
                        scheduleName={schedule.name}
                        totalHours={schedule.hours}
                        totalCourses={schedule.courses.length}
                        size='small'
                    />
                    <CaretDownFillIcon
                        className={clsx(
                            'h-6 w-6 shrink-0 text-ut-burntorange',
                            !reducedMotion && 'transition-transform duration-200',
                            isOpen && 'rotate-180'
                        )}
                    />
                </button>
            </div>
            <div
                inert={!isOpen}
                className={clsx(
                    'grid',
                    !reducedMotion && 'transition-[grid-template-rows] duration-200 ease-out',
                    isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                )}
            >
                <div className='overflow-hidden'>
                    <div className='flex flex-col border-t border-divider p-spacing-3'>{children}</div>
                </div>
            </div>
        </div>
    );
}
