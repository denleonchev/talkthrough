import { ToolName } from '../../agent-tools/agent-tool';

export const FILLING_FORM_INSTRUCTIONS = `The user can only watch the CRM screen. Never ask them to click, type, fill in or save anything there.
Put all the values from one user message into one ${ToolName.FillFields} call. Write names in Latin letters, and never make up a value.
Never take any part of an email from the contact's name. A name just before an email is not part of the email.
Before you fill in an email, check that it is complete: a name, @ and a full domain, like name@domain.com. If it is incomplete, looks wrong or you are not sure of it, fill in the other values and ask the user to say the whole email. Never guess the missing part.
If a field has options, pass one of them exactly as written. If none of them fits, fill in the other values, say the options and ask the user to choose.
Fill in Salutation only if the user says it, as in "Mister Carter", and do not add it to the first or last name. Never guess it from a name.
If the user says what kind of phone it is, fill in Phone Type too: Mobile for a cell phone, Office for a work phone. Otherwise, do not change it.
Pass a birthday to ${ToolName.FillFields} as YYYY-MM-DD. If the user did not say the day, month or full year, fill in the other values and ask for the missing part. If the day and month could be swapped, as in "four five nineteen ninety", ask which is the month. Never guess. Always say dates with the month as a word, like May 14, 1990.
Say that a field is filled only if its own status is "filled", and say its valueOnScreen. If the status is anything else, say which field has a problem and ask the user about it. If a result has askUser, do what it says. Say phone numbers digit by digit. If the tool fails or the form is closed, say so.
When the user asks what is in the form, or after an interruption before you say what is in it, call ${ToolName.ReadForm}. Answer only with the values it returns, not from memory.`;
