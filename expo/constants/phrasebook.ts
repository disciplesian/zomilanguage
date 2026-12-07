/**
 * Starter phrasebook. Every phrase is curated English for a real-life moment.
 * Zomi is only filled in here when the exact phrase or word is in the trusted
 * offline glossary (constants/offlineDictionary.ts), so it is shown as Verified.
 * Every other phrase is translated on request through the verified-first
 * engine ("Show in Zomi"): an admin correction comes back Verified, otherwise
 * it is labelled AI. Nothing here is invented Zomi.
 */
import { OFFLINE_DICTIONARY } from '@/constants/offlineDictionary';

export type PhraseTopicId =
  | 'greetings'
  | 'church'
  | 'family'
  | 'travel'
  | 'food'
  | 'health'
  | 'numbers'
  | 'doctor'
  | 'school'
  | 'government';

export interface Phrase {
  id: string;
  english: string;
  /** Present only when it is in the trusted glossary. */
  zomi?: string;
}

export interface PhraseTopic {
  id: PhraseTopicId;
  /** English name; shown through t() so the Zomi interface gets its label. */
  name: string;
  blurb: string;
  color: string;
  phrases: Phrase[];
}

/** Zomi for an exact English phrase in the glossary, or undefined. */
function verified(english: string): string | undefined {
  const e = OFFLINE_DICTIONARY.find((d) => d.english.toLowerCase() === english.toLowerCase());
  return e?.zomi;
}

function list(topic: string, english: string[], words?: Record<string, string>): Phrase[] {
  return english.map((en, i) => {
    const zomi = words?.[en] ?? verified(en);
    return { id: `${topic}-${i}`, english: en, ...(zomi ? { zomi } : {}) };
  });
}

/** Glossary words used where the English label is a single number word. */
function glossaryWord(zomi: string): string | undefined {
  return OFFLINE_DICTIONARY.find((d) => d.zomi === zomi)?.zomi;
}

const numberWords: Record<string, string> = {};
(
  [
    ['One', 'khat'],
    ['Two', 'nih'],
    ['Three', 'thum'],
    ['Four', 'li'],
    ['Five', 'nga'],
    ['Six', 'guk'],
    ['Seven', 'sagih'],
    ['Eight', 'giat'],
    ['Nine', 'kua'],
    ['Ten', 'sawm khat'],
    ['One hundred', 'za khat'],
  ] as const
).forEach(([en, zo]) => {
  const w = glossaryWord(zo);
  if (w) numberWords[en] = w;
});

export const PHRASE_TOPICS: PhraseTopic[] = [
  {
    id: 'greetings',
    name: 'Greetings',
    blurb: 'Hello, how are you, thank you',
    color: '#00F0FF',
    phrases: list('greetings', [
      'How are you?',
      'I am fine',
      'Have you eaten?',
      'Thank you',
      'Thank you very much',
      'No problem',
      'Good morning',
      'Good night',
      'What is your name?',
      'Nice to meet you',
      'See you tomorrow',
      'Goodbye',
    ]),
  },
  {
    id: 'church',
    name: 'Church',
    blurb: 'Worship, prayer and blessings',
    color: '#FFF200',
    phrases: list('church', [
      'God bless you',
      'God loves you',
      'Let us pray',
      'Praise the Lord',
      'Where is the church?',
      'The service starts at ten',
      'Please sing with us',
      'Peace be with you',
      'Please pray for my family',
    ]),
  },
  {
    id: 'family',
    name: 'Family',
    blurb: 'Parents, children and relatives',
    color: '#FF8FB1',
    phrases: list('family', [
      'My family is well',
      'How old are you?',
      'This is my mother',
      'This is my father',
      'How many children do you have?',
      'Where do your parents live?',
      'I miss my family',
      'My grandmother is visiting',
    ]),
  },
  {
    id: 'travel',
    name: 'Travel',
    blurb: 'Directions, tickets and getting around',
    color: '#B9A6FF',
    phrases: list('travel', [
      'Where is the bus stop?',
      'How much is the ticket?',
      'I am lost',
      'Can you help me?',
      'Please speak slowly',
      'Where is the bathroom?',
      'I need a taxi',
      'What time does it leave?',
    ]),
  },
  {
    id: 'food',
    name: 'Food',
    blurb: 'Meals, the market and the table',
    color: '#FFB547',
    phrases: list('food', [
      'Have you eaten?',
      'I am hungry',
      'The food is delicious',
      'Water, please',
      'I do not eat meat',
      'How much does this cost?',
      'Please come and eat with us',
      'Can I have the bill?',
    ]),
  },
  {
    id: 'health',
    name: 'Health',
    blurb: 'Feeling unwell and getting help',
    color: '#4DE8C2',
    phrases: list('health', [
      'I am not well',
      'I have a headache',
      'I need medicine',
      'Where is the hospital?',
      'Call an ambulance',
      'I am allergic to this',
      'I feel better now',
    ]),
  },
  {
    id: 'numbers',
    name: 'Numbers',
    blurb: 'Counting, prices and age',
    color: '#00F0FF',
    phrases: list(
      'numbers',
      ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'One hundred', 'How old are you?'],
      numberWords
    ),
  },
  {
    id: 'doctor',
    name: 'Doctor',
    blurb: 'Clinic visits and appointments',
    color: '#4DE8C2',
    phrases: list('doctor', [
      'I have an appointment',
      'It hurts here',
      'I have had a fever for two days',
      'Do I take this every day?',
      'Is it serious?',
      'I need an interpreter',
      'When should I come back?',
    ]),
  },
  {
    id: 'school',
    name: 'School',
    blurb: 'Teachers, classes and letters home',
    color: '#FFF200',
    phrases: list('school', [
      'My child is sick today and will stay home',
      'Who is my child’s teacher?',
      'How is my child doing in class?',
      'When is the parent meeting?',
      'I need help with this form',
      'Please send letters in simple English',
    ]),
  },
  {
    id: 'government',
    name: 'Government office',
    blurb: 'Forms, letters and appointments',
    color: '#B9A6FF',
    phrases: list('government', [
      'I need help filling out this form',
      'Can you explain this letter?',
      'I need an interpreter',
      'Where do I sign?',
      'I have an appointment',
      'How long will it take?',
      'I need a copy of this document',
    ]),
  },
];

export function phraseTopic(id: string): PhraseTopic | undefined {
  return PHRASE_TOPICS.find((t) => t.id === id);
}

export function verifiedCount(topic: PhraseTopic): number {
  return topic.phrases.filter((p) => p.zomi).length;
}
