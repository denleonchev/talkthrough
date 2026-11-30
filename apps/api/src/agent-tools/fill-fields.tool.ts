import { Injectable } from '@nestjs/common';
import { CrmService, type FormField } from '../crm/crm.service';
import type { GeminiLiveToolResult } from '../gemini-live/gemini-live.client';
import { type AgentTool, ToolStatus } from './agent-tool';
import { FILL_FIELDS_DEFINITION } from './fill-fields.definition';

const FieldStatus = {
  Filled: 'filled',
  ChangedByCrm: 'changed_by_crm',
  NotFound: 'not_found',
  Failed: 'failed',
} as const;

interface FieldValue {
  label: string;
  value: string;
}

@Injectable()
export class FillFieldsTool implements AgentTool {
  readonly definition = FILL_FIELDS_DEFINITION;

  constructor(private readonly crmService: CrmService) {}

  async run(sessionId: string, { fields }: Record<string, unknown>) {
    if (!this.areFieldValues(fields)) return { status: ToolStatus.InvalidArguments };

    const formFields = await this.crmService.readContactForm(sessionId);
    if (!formFields) return { status: ToolStatus.FormClosed };

    const results: GeminiLiveToolResult[] = [];
    for (const { label, value } of fields) {
      const field = this.findField(formFields, label);
      results.push(
        field ? await this.fillField(sessionId, field, value.trim()) : { label, status: FieldStatus.NotFound },
      );
    }
    return { status: ToolStatus.Done, results };
  }

  private async fillField(sessionId: string, { id, label }: FormField, value: string): Promise<GeminiLiveToolResult> {
    try {
      const valueOnScreen = await this.crmService.fillField(sessionId, id, value);
      const status = valueOnScreen === value ? FieldStatus.Filled : FieldStatus.ChangedByCrm;
      return { label, status, valueOnScreen };
    } catch {
      return { label, status: FieldStatus.Failed };
    }
  }

  private findField(formFields: FormField[], label: string): FormField | undefined {
    const searchedLabel = label.trim().toLowerCase();
    return formFields.find((field) => field.label.toLowerCase() === searchedLabel);
  }

  private areFieldValues(fields: unknown): fields is FieldValue[] {
    return (
      Array.isArray(fields) &&
      fields.length > 0 &&
      fields.every(
        (field: Partial<FieldValue> | null) => typeof field?.label === 'string' && typeof field.value === 'string',
      )
    );
  }
}
