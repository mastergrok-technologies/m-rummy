import { Share } from 'react-native';
import { scoreSummary } from '../../../public/ui/score-summary.js';

/** The points as a message, for WhatsApp or whatever else the phone offers. */
export const shareScores = room => Share.share({ message: scoreSummary(room) }).catch(() => { /* Closed without sharing. */ });
