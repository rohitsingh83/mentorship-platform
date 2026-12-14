import { config, useSupabase } from '../config.js';
import { createMemoryStore } from './memory.js';
import { createSupabaseAdmin, createSupabaseStore } from './supabase.js';

export function createStore() {
  if (useSupabase) return createSupabaseStore(createSupabaseAdmin(config.supabaseUrl, config.supabaseServiceKey));
  return createMemoryStore();
}
