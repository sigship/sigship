<script setup lang="ts">
import { createClient } from '@supabase/supabase-js';
const admin = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY);
const purge = () => admin.from('orders').delete().lt('created_at', '2026-01-01');
</script>
<template><button @click="purge">Purge</button></template>
