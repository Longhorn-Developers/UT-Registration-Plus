import renameSchedule from '@pages/background/lib/renameSchedule';
import Text from '@views/components/common/Text/Text';
import type { JSX } from 'react';
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';

/**
 * Props for ScheduleTotalHoursAndCourses
 */
export interface ScheduleTotalHoursAndCoursesProps {
    scheduleId?: string;
    scheduleName: string;
    totalHours: number;
    totalCourses: number;
    size?: 'small';
}

/**
 * The ScheduleTotalHoursAndCourses as per the Labels and Details Figma section
 *
 * @param scheduleName - The name of the schedule.
 * @param totalHours - The total number of hours.
 * @param totalCourses - The total number of courses.
 * @param size - The size of the component, where small shows a smaller, brand-colored name.
 * @returns The rendered ScheduleTotalHoursAndCourses component.
 */
export default function ScheduleTotalHoursAndCourses({
    scheduleId,
    scheduleName,
    totalHours,
    totalCourses,
    size,
}: ScheduleTotalHoursAndCoursesProps): JSX.Element {
    const isSmall = size === 'small';
    const nameColor = isSmall ? 'text-ut-burntorange' : 'text-content';
    const [isEditingName, setIsEditingName] = useState(false);
    const [displayName, setDisplayName] = useState(scheduleName);
    const [editorValue, setEditorValue] = useState(scheduleName);
    const editorRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setDisplayName(scheduleName);
        setEditorValue(scheduleName);
    }, [scheduleName]);

    useEffect(() => {
        if (!isEditingName) {
            return;
        }
        const editor = editorRef.current;
        if (editor) {
            editor.focus();
            editor.setSelectionRange(0, editor.value.length);
        }
    }, [isEditingName]);

    const handleBlur = useCallback(async () => {
        const trimmedName = editorValue.trim();
        if (!trimmedName) {
            setEditorValue(displayName);
            setIsEditingName(false);
            return;
        }

        if (trimmedName !== displayName && scheduleId) {
            const nextName = await renameSchedule(scheduleId, trimmedName);
            if (nextName) {
                setDisplayName(nextName);
                setEditorValue(nextName);
            }
        } else {
            setEditorValue(displayName);
        }

        setIsEditingName(false);
    }, [displayName, editorValue, scheduleId]);

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            handleBlur();
        }
        if (e.key === 'Escape') {
            setEditorValue(displayName);
            setIsEditingName(false);
        }
        if (e.key === 'Delete') {
            e.stopPropagation();
        }
    };

    return (
        <div className={`gap-0.5 grid ${isSmall ? 'min-w-0 flex-1' : ''}`}>
            {isEditingName ? (
                <Text
                    variant={isSmall ? 'h3' : 'h1'}
                    as='input'
                    className={`block min-w-0 w-full ${nameColor} flex-initial overflow-hidden border-0 bg-transparent px-0 outline-blue-500`}
                    value={editorValue}
                    onChange={e => setEditorValue(e.target.value)}
                    onBlur={handleBlur}
                    onKeyDown={handleKeyDown}
                    ref={editorRef}
                />
            ) : (
                <Text
                    className={`block truncate ${nameColor} flex-initial overflow-hidden ${
                        scheduleId ? 'cursor-pointer' : 'cursor-text'
                    }`}
                    variant={isSmall ? 'h3' : 'h1'}
                    as='div'
                    onDoubleClick={() => {
                        if (!scheduleId) {
                            return;
                        }
                        setEditorValue(displayName);
                        setIsEditingName(true);
                    }}
                >
                    {displayName}
                </Text>
            )}
            <Text
                variant='h4'
                as='p'
                className={`${isSmall ? 'text-content' : 'text-ut-burntorange dark:text-content-muted'} inline-flex gap-3`}
            >
                <span>
                    {totalHours}&nbsp;
                    <span className='ml-0.5 uppercase'>{totalHours === 1 ? 'Hour' : 'Hours'}</span>
                </span>
                <span>
                    {totalCourses}&nbsp;
                    <span className='ml-0.5 uppercase'>{totalCourses === 1 ? 'Course' : 'Courses'}</span>
                </span>
            </Text>
        </div>
    );
}
