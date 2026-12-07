import { Switch } from '@headlessui/react';
import type { JSX } from 'react';
import { useEffect, useState } from 'react';

type ToggleSwitchProps = {
    controlled?: boolean;
    isChecked?: boolean;
    onChange?: (checked: boolean) => void;
};

/**
 * A custom switch button component.
 *
 * @param isChecked - The initial checked state of the switch button.
 * @param onChange - The callback function to be called when the switch button is toggled.
 * @returns The rendered SwitchButton component.
 */
const SwitchButton = ({ isChecked = true, controlled = false, onChange }: ToggleSwitchProps): JSX.Element => {
    const [localEnabled, setEnabled] = useState(isChecked);

    const enabled = controlled ? isChecked : localEnabled;

    useEffect(() => {
        setEnabled(isChecked);
    }, [isChecked]);

    const handleChange = (checked: boolean) => {
        setEnabled(checked);
        if (onChange) {
            onChange(checked);
        }
    };

    return (
        <Switch
            checked={enabled}
            onChange={handleChange}
            className={`${enabled ? 'bg-[#579D42]' : 'bg-surface-switch'}
          relative inline-flex items-center h-8 w-13 rounded-full transition-colors ease-in-out duration-200 min-w-[52px] cursor-pointer`}
        >
            <span
                className={`${enabled ? 'translate-x-6' : 'translate-x-1'}
            inline-block w-6 h-6 transform bg-white rounded-full transition-transform ease-in-out duration-200`}
            />
        </Switch>
    );
};

export default SwitchButton;
