import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Switch, View } from 'react-native';
import { Bell, BellOff } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { registerStaffPushDevice } from '@/lib/portal';
import { pushSupported, registerForPushNotifications } from '@/lib/push';
import { ActionButton, InlineError, errorText, tapFeedback, ui, type TokenGetter } from './adminUi';

type State =
  | { kind: 'loading' }
  | { kind: 'unsupported' }
  | { kind: 'denied' }
  | { kind: 'ready'; deviceToken: string; enabled: boolean };

/**
 * "Staff alerts": registers this iPhone for new suggestions, reports and
 * feedback the person's role can act on, with an on/off switch.
 */
export default function StaffAlertsCard({ getToken }: { getToken: TokenGetter }) {
  const [state, setState] = useState<State>(() => (pushSupported() ? { kind: 'loading' } : { kind: 'unsupported' }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const connect = async () => {
    setError(null);
    try {
      const deviceToken = await registerForPushNotifications();
      if (!deviceToken) {
        setState({ kind: 'denied' });
        return;
      }
      const enabled = await registerStaffPushDevice(await getToken(), deviceToken);
      setState({ kind: 'ready', deviceToken, enabled });
    } catch (e) {
      setState({ kind: 'denied' });
      setError(errorText(e, 'Could not turn on alerts on this iPhone.'));
    }
  };

  useEffect(() => {
    if (started.current || !pushSupported()) return;
    started.current = true;
    void connect();
    // Register once when the console opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = async (value: boolean) => {
    if (state.kind !== 'ready') return;
    tapFeedback();
    setBusy(true);
    setError(null);
    setState({ ...state, enabled: value });
    try {
      const enabled = await registerStaffPushDevice(await getToken(), state.deviceToken, value);
      setState({ ...state, enabled });
    } catch (e) {
      setState({ ...state, enabled: !value });
      setError(errorText(e, 'Could not change alerts.'));
    } finally {
      setBusy(false);
    }
  };

  if (state.kind === 'unsupported') {
    if (Platform.OS === 'web') return null;
    return (
      <GlassCard variant="default" style={ui.card}>
        <View style={[ui.rowLine, { gap: 10 }]}>
          <BellOff size={18} color={Colors.textSecondary} />
          <Text style={[ui.body, { flex: 1 }]}>
            Staff alerts come to iPhone for now. On this device, new items show in the Overview.
          </Text>
        </View>
      </GlassCard>
    );
  }

  return (
    <GlassCard variant="default" style={ui.card}>
      <View style={[ui.rowLine, { gap: 12 }]}>
        <Bell size={20} color={Colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={ui.sectionTitle}>Staff alerts</Text>
          <Text style={ui.body}>
            {state.kind === 'denied'
              ? 'Notifications are off for Zomi Translator on this iPhone.'
              : 'A notification on this iPhone when a new suggestion, report or feedback message needs your role.'}
          </Text>
        </View>
        {state.kind === 'ready' ? (
          <Switch
            value={state.enabled}
            disabled={busy}
            onValueChange={(v) => void toggle(v)}
            trackColor={{ true: Colors.primary, false: 'rgba(255,255,255,0.2)' }}
            accessibilityLabel="Staff alerts"
            testID="staff-alerts-switch"
          />
        ) : null}
      </View>
      {state.kind === 'denied' ? (
        <View style={{ marginTop: 12 }}>
          <ActionButton label="Open Settings" tone="quiet" compact onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}
      <InlineError message={error} />
    </GlassCard>
  );
}
