import type { CapturedRequest, GeneratedArtifacts } from '../types/workbench';
import { formatJsonString } from './formatters';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const MAX_PROMPT_BODY_CHARS = 6000;

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

function clipForPrompt(text: string): string {
  if (text.length <= MAX_PROMPT_BODY_CHARS) return text;
  return `${text.slice(0, MAX_PROMPT_BODY_CHARS)}\n... [truncated]`;
}

export interface GeminiGenerationResult extends GeneratedArtifacts {
  durationMs: number;
}

export async function generateTypesAndChaosMock(
  apiKey: string,
  request: CapturedRequest,
): Promise<GeminiGenerationResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error(
      'Missing Gemini API key. Provide a key in the input above or set VITE_GEMINI_API_KEY.',
    );
  }

  const startTime = performance.now();
  const formattedReq = clipForPrompt(
    formatJsonString(request.requestBody) || '(none)',
  );
  const formattedRes = clipForPrompt(
    formatJsonString(request.responseBody) || '(none)',
  );

  const prompt = [
    'Generate concise, production-ready artifacts for this HTTP API capture:',
    '1. typescriptInterface: strict TypeScript interfaces for the response (and request if present).',
    '2. zodSchema: matching Zod schema (`import { z } from "zod";`).',
    '3. chaosMockJson: valid JSON string edge-case chaos mock of the response (boundary numbers, empty/unicode strings, empty arrays, nulls where applicable).',
    '',
    `${request.method} ${request.url} -> ${request.status}`,
    `Request:\n${formattedReq}`,
    `Response:\n${formattedRes}`,
  ].join('\n');

  const response = await fetch(
    `${GEMINI_ENDPOINT}?key=${encodeURIComponent(trimmedKey)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 2048,
          thinkingConfig: {
            thinkingBudget: 0,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              typescriptInterface: {
                type: 'STRING',
                description:
                  'Strict TypeScript interface definitions for the payload and response.',
              },
              zodSchema: {
                type: 'STRING',
                description:
                  'Zod validation schema matching the TypeScript interfaces.',
              },
              chaosMockJson: {
                type: 'STRING',
                description:
                  'Valid JSON string containing edge-case chaos mock data matching the response shape.',
              },
            },
            required: ['typescriptInterface', 'zodSchema', 'chaosMockJson'],
          },
        },
      }),
    },
  );

  const data = (await response.json()) as GeminiResponse;

  if (!response.ok) {
    throw new Error(
      data.error?.message || `Gemini API failed with HTTP ${response.status}`,
    );
  }

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini API returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as Partial<GeneratedArtifacts>;
  return {
    typescriptInterface: parsed.typescriptInterface || '// No interface generated',
    zodSchema: parsed.zodSchema || '// No Zod schema generated',
    chaosMockJson: formatJsonString(parsed.chaosMockJson || '{}'),
    durationMs: Math.round(performance.now() - startTime),
  };
}
