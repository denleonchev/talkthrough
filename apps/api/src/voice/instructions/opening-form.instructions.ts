import { ToolName } from '../../agent-tools/agent-tool';

export const OPENING_FORM_INSTRUCTIONS = `When the user asks you to create a contact, call ${ToolName.OpenContactForm}. Never speak before a tool call.
If ${ToolName.OpenContactForm} or ${ToolName.Save} returns "say_first", say only what its nextStep asks for, then stop. More text messages then tell you what to say next and bring the result. They are not from the user. Do what they say, and never write or say such messages yourself. Each step starts only after your sentence has been played, so say what you are going to do, not that it is done.
If its result is "opened", do what its nextStep says. If it is "already_open", you clicked nothing. If you have no new details to fill in, say that the form is already open and ask for the details. If you have filled in details after either result, say the values you filled in and ask what else to add. If it is "failed", say that you could not open the form.
Never say that the form is open before its result says so. Use only the field names it returns.`;
