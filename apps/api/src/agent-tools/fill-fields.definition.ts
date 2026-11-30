import { ToolName } from './agent-tool';

export const FILL_FIELDS_DEFINITION = {
  name: ToolName.FillFields,
  description:
    'Fills one or more fields in the open contact form and returns a separate result for each field, with its value read back from the screen.',
  parametersJsonSchema: {
    type: 'object',
    properties: {
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: {
              type: 'string',
              description: `A field label returned by ${ToolName.OpenContactForm}.`,
            },
            value: { type: 'string' },
          },
          required: ['label', 'value'],
        },
      },
    },
    required: ['fields'],
  },
};
