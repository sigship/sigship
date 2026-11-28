<script setup lang="ts">
import { computed } from 'vue';
import { renderMarkdown } from '../lib/markdown';

const props = defineProps<{ body: string }>();
const bodyHtml = computed(() => renderMarkdown(props.body));
</script>

<template>
  <div class="policy" v-html="bodyHtml" />
</template>
