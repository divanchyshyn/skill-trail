import type { Language } from '../types'

const en = {
  newFind: 'New find',
  find: 'Find',
  readAloud: 'Read aloud',
  stop: 'Stop',
  next: 'Continue',
  back: 'Back',
  photo: 'Photo',
  logbook: 'Logbook',
  notSeen: 'New',
  surface: 'The surface',
  nothingYet: 'The first find is a little deeper.',
}

const nb: typeof en = {
  newFind: 'Nytt funn',
  find: 'Funn',
  readAloud: 'Les høyt',
  stop: 'Stopp',
  next: 'Videre',
  back: 'Tilbake',
  photo: 'Foto',
  logbook: 'Loggbok',
  notSeen: 'Ny',
  surface: 'Overflaten',
  nothingYet: 'Det første funnet er litt dypere.',
}

export type FindTexts = typeof en

export function findTexts(language: Language): FindTexts {
  return language === 'nb' ? nb : en
}
