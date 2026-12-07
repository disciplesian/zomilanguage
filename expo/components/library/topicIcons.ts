import {
  Church,
  Hand,
  Hash,
  HeartPulse,
  Landmark,
  Plane,
  School,
  Stethoscope,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react-native';

import type { PhraseTopicId } from '@/constants/phrasebook';

export const TOPIC_ICONS: Record<PhraseTopicId, LucideIcon> = {
  greetings: Hand,
  church: Church,
  family: Users,
  travel: Plane,
  food: UtensilsCrossed,
  health: HeartPulse,
  numbers: Hash,
  doctor: Stethoscope,
  school: School,
  government: Landmark,
};
