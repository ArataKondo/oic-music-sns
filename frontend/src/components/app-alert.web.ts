import type { AlertButton } from 'react-native';

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    const prompt = [title, message].filter(Boolean).join('\n\n');
    if (!buttons?.length) {
      window.alert(prompt);
      return;
    }
    const confirmed = window.confirm(prompt);
    const selected = buttons.find(button => confirmed ? button.style !== 'cancel' : button.style === 'cancel');
    selected?.onPress?.();
  },
};
