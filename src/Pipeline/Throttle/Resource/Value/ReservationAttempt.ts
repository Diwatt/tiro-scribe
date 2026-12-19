import type { Reservation } from './Reservation';
import type { Shortage } from './Shortage';

/** The resource reserver's answer to a demand: reserved, or short. */
export type ReservationAttempt = Reservation | Shortage;
