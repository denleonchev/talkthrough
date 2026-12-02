import { FILLING_FORM_INSTRUCTIONS } from './instructions/filling-form.instructions';
import { OPENING_FORM_INSTRUCTIONS } from './instructions/opening-form.instructions';
import { QUESTIONS_INSTRUCTIONS } from './instructions/questions.instructions';
import { ROLE_INSTRUCTIONS } from './instructions/role.instructions';
import { SAVING_INSTRUCTIONS } from './instructions/saving.instructions';

export const VOICE_INSTRUCTIONS = [
  ROLE_INSTRUCTIONS,
  OPENING_FORM_INSTRUCTIONS,
  FILLING_FORM_INSTRUCTIONS,
  SAVING_INSTRUCTIONS,
  QUESTIONS_INSTRUCTIONS,
].join('\n');
