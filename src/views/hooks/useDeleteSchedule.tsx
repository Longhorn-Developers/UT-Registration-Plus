import deleteSchedule from '@pages/background/lib/deleteSchedule';
import type { UserSchedule } from '@shared/types/UserSchedule';
import { Button } from '@views/components/common/Button';
import { usePrompt } from '@views/components/common/DialogProvider/DialogProvider';
import Text from '@views/components/common/Text/Text';
import TrashIcon from '~icons/ph/trash';

/**
 * Hook that deletes a schedule, asking for confirmation first when it has courses.
 *
 * @returns A function that deletes the given schedule.
 */
export default function useDeleteSchedule(): (schedule: UserSchedule) => void {
    const showDialog = usePrompt();

    return schedule => {
        if (schedule.courses.length <= 0) {
            deleteSchedule(schedule.id);
            return;
        }
        showDialog({
            title: 'Delete schedule?',
            description: (
                <>
                    <Text>Deleting </Text>
                    <Text className='text-ut-burntorange'>{schedule.name}</Text>
                    <Text> is permanent and will remove all added courses from </Text>
                    <Text className='text-ut-burntorange'>{schedule.name}</Text>
                    <Text>.</Text>
                </>
            ),
            buttons: close => (
                <>
                    <Button variant='minimal' color='ut-black' onClick={close}>
                        Cancel
                    </Button>
                    <Button
                        variant='filled'
                        color='theme-red'
                        icon={TrashIcon}
                        onClick={() => {
                            close();
                            deleteSchedule(schedule.id);
                        }}
                    >
                        Delete permanently
                    </Button>
                </>
            ),
        });
    };
}
