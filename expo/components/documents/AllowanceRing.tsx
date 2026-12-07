import React from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { FileText } from 'lucide-react-native';

/** A ring that shows how much of the week's document allowance is left. */
export default function AllowanceRing({ remaining, limit, size = 76 }: { remaining: number; limit: number; size?: number }) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = limit > 0 ? Math.max(0, Math.min(1, remaining / limit)) : 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.12)" strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="#00F0FF"
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - share)}
        />
      </Svg>
      <FileText size={size * 0.34} color="#FFFFFF" />
    </View>
  );
}
