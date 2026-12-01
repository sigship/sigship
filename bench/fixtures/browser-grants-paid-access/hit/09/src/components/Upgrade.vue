<script setup lang="ts">
import { supabase } from '@/lib/supabase';
const props = defineProps<{ orgId: string }>();
const upgrade = () => supabase.from('orgs').update({ tier: 'enterprise' }).eq('id', props.orgId);
</script>
<template><button @click="upgrade">Go Enterprise</button></template>
