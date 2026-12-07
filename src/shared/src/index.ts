import { z } from 'zod';
import { GraphFileSchema } from './schemas';

export * from './blob';
export * from './events/address';
export * from './events/agentDeclaration';
export * from './events/applicability';
export * from './events/authors';
export * from './events/branchFold';
export * from './events/branchLog';
export * from './events/cascade';
export * from './events/causalClock';
export * from './events/causality';
export * from './events/derivedNode';
export * from './events/fork';
export * from './events/fromCommitOperation';
export * from './events/genesis';
export * from './events/judgment';
export * from './events/merge';
export * from './events/participation';
export * from './events/project';
export * from './events/properties';
export * from './events/sheetKind';
export * from './events/sheetRef';
export * from './events/unified';
export * from './graph/neighborhood';
export * from './migrations';
export * from './schemas';
export * from './search/searchFiles';
export * from './search/searchSheet';
export * from './template/applied';
export * from './template/effective';
export * from './template/fold';
export * from './template/fromSheet';
export * from './template/kind';
export * from './template/kindLocale';
export * from './template/propertyName';
export * from './template/propertySchema';
export * from './template/propertyType';
export * from './template/registry';
export * from './template/seed';
export * from './template/seedLocale';
export * from './template/toulmin';
export * from './template/types';
export * from './template/version';

// --- HTTP API request/response schemas ---
export const CreateFileRequestSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  sheet: z.object({ name: z.string().optional() }).optional(),
});
export type CreateFileRequest = z.infer<typeof CreateFileRequestSchema>;

export const UpdateFileRequestSchema = GraphFileSchema;
export type UpdateFileRequest = z.infer<typeof UpdateFileRequestSchema>;
export * from './store/eventStore';
export * from './store/localStore';
export * from './store/sqlDriver';
export * from './store/sqlDriverContract';
