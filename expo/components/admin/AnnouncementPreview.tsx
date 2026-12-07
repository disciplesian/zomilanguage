import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Battery, EyeOff, Lock, Signal, Wifi, X } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import { AnnouncementCard } from '@/components/AnnouncementBanner';
import Colors from '@/constants/colors';
import type { AnnouncementPlatform } from '@/lib/portal';
import { tapFeedback, ui } from './adminUi';

type Device = 'ios' | 'android' | 'web';

const DEVICES: { id: Device; label: string }[] = [
  { id: 'ios', label: 'iPhone' },
  { id: 'android', label: 'Android' },
  { id: 'web', label: 'Website' },
];

const APP_ICON = require('../../assets/images/icon.png');

const shows = (platform: AnnouncementPlatform, device: Device) => platform === 'all' || platform === device;

/** Grey bars standing in for the translator below the banner. */
function Placeholder() {
  return (
    <View style={{ gap: 8, marginTop: 12 }}>
      <View style={[styles.bar, { height: 64 }]} />
      <View style={[styles.bar, { width: '60%' }]} />
      <View style={[styles.bar, { width: '80%' }]} />
    </View>
  );
}

function StatusIcons() {
  return (
    <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
      <Signal size={11} color="#fff" />
      <Wifi size={11} color="#fff" />
      <Battery size={13} color="#fff" />
    </View>
  );
}

function IPhoneFrame({ title, body }: { title: string; body: string }) {
  return (
    <View style={[styles.phone, { borderRadius: 34 }]}>
      <View style={styles.iosStatus}>
        <Text style={styles.statusTime}>9:41</Text>
        <View style={styles.island} />
        <StatusIcons />
      </View>
      <Text style={styles.iosHeader}>Zomi Translator</Text>
      <AnnouncementCard title={title} body={body} variant="ios" />
      <Placeholder />
    </View>
  );
}

function AndroidFrame({ title, body }: { title: string; body: string }) {
  return (
    <View style={[styles.phone, { borderRadius: 22 }]}>
      <View style={styles.androidStatus}>
        <Text style={styles.statusTime}>9:41</Text>
        <View style={styles.punchHole} />
        <StatusIcons />
      </View>
      <Text style={styles.androidHeader}>Zomi Translator</Text>
      <AnnouncementCard title={title} body={body} variant="android" />
      <Placeholder />
    </View>
  );
}

/** Mirrors the website banner (web/src/components/AnnouncementBanner.tsx). */
function WebFrame({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.browser}>
      <View style={styles.browserBar}>
        <View style={{ flexDirection: 'row', gap: 5 }}>
          <View style={[styles.dot, { backgroundColor: '#ff5f57' }]} />
          <View style={[styles.dot, { backgroundColor: '#febc2e' }]} />
          <View style={[styles.dot, { backgroundColor: '#28c840' }]} />
        </View>
        <View style={styles.url}>
          <Lock size={10} color="rgba(255,255,255,0.5)" />
          <Text style={styles.urlText} numberOfLines={1}>
            zomitranslator.com
          </Text>
        </View>
      </View>
      <View style={styles.webBody}>
        <View style={styles.webNav}>
          <Image source={APP_ICON} style={{ width: 20, height: 20, borderRadius: 5 }} />
          <Text style={styles.webBrand}>Zomi Translator</Text>
        </View>
        <View style={styles.webBanner}>
          <Image source={APP_ICON} style={{ width: 28, height: 28, borderRadius: 7 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.webTitle}>{title}</Text>
            <Text style={styles.webText}>{body}</Text>
          </View>
          <X size={14} color="rgba(255,255,255,0.55)" />
        </View>
        <Placeholder />
      </View>
    </View>
  );
}

/**
 * Live preview of the banner on each platform while it's written.
 * Platforms the announcement isn't sent to are marked "Not shown here".
 */
export default function AnnouncementPreview({
  title,
  body,
  platform,
}: {
  title: string;
  body: string;
  platform: AnnouncementPlatform;
}) {
  const [device, setDevice] = useState<Device>(platform === 'all' ? 'ios' : platform);
  // Jump to the chosen platform when the audience changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the platform picker above
    if (platform !== 'all') setDevice(platform);
  }, [platform]);

  const t = title.trim() || 'Your title';
  const b = body.trim() || 'Your message appears here.';
  const visible = shows(platform, device);

  return (
    <View style={{ marginBottom: 12 }} testID="announcement-preview">
      <Text style={[ui.fieldLabel, { marginBottom: 6 }]}>Preview</Text>
      <View style={styles.segment} accessibilityRole="tablist">
        {DEVICES.map((d) => {
          const on = d.id === device;
          const off = !shows(platform, d.id);
          return (
            <Pressable
              key={d.id}
              onPress={() => {
                tapFeedback();
                setDevice(d.id);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={off ? `${d.label}, not shown` : d.label}
              style={[styles.segmentItem, on && styles.segmentOn]}
            >
              <Text style={[styles.segmentText, on && { color: Colors.background }, off && !on && { opacity: 0.45 }]}>
                {d.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.stage}>
        <View style={{ opacity: visible ? 1 : 0.28 }} pointerEvents="none">
          {device === 'ios' ? (
            <IPhoneFrame title={t} body={b} />
          ) : device === 'android' ? (
            <AndroidFrame title={t} body={b} />
          ) : (
            <WebFrame title={t} body={b} />
          )}
        </View>
        {!visible ? (
          <View style={styles.hiddenBadge}>
            <EyeOff size={14} color={Colors.text} />
            <Text style={styles.hiddenText}>Not shown on {DEVICES.find((d) => d.id === device)?.label}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    padding: 3,
    marginBottom: 10,
  },
  segmentItem: { flex: 1, minHeight: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: Colors.primary },
  segmentText: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  stage: {
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.22)',
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  phone: {
    width: '100%',
    maxWidth: 300,
    backgroundColor: '#2A2F45',
    borderWidth: 6,
    borderColor: '#0E1120',
    paddingHorizontal: 12,
    paddingBottom: 18,
    overflow: 'hidden',
  },
  iosStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, paddingHorizontal: 8 },
  island: { width: 72, height: 20, borderRadius: 12, backgroundColor: '#000' },
  androidStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, paddingHorizontal: 4 },
  punchHole: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#000' },
  statusTime: { fontSize: 12, fontWeight: '600', color: '#fff' },
  iosHeader: { fontSize: 17, fontWeight: '600', color: Colors.text, textAlign: 'center', marginVertical: 12 },
  androidHeader: { fontSize: 18, fontWeight: '500', color: Colors.text, marginVertical: 12, marginLeft: 4 },
  bar: { height: 12, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.08)' },
  browser: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: '#10131F',
  },
  browserBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#1B1F30',
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  url: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  urlText: { fontSize: 12, color: 'rgba(255,255,255,0.6)' },
  webBody: { padding: 12 },
  webNav: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  webBrand: { fontSize: 13, fontWeight: '600', color: '#fff' },
  webBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,208,0,0.3)',
    backgroundColor: 'rgba(255,208,0,0.1)',
  },
  webTitle: { fontSize: 13, fontWeight: '600', color: '#fff' },
  webText: { fontSize: 13, color: 'rgba(255,255,255,0.75)', marginTop: 2, lineHeight: 18 },
  hiddenBadge: {
    position: 'absolute',
    top: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(14,17,32,0.92)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  hiddenText: { fontSize: 13, fontWeight: '600', color: Colors.text },
});
