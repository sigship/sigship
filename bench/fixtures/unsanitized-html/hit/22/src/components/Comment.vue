<script setup lang="ts">
import { computed } from 'vue';
import { renderMarkdown } from '../lib/markdown';

const props = defineProps<{ comment: { body: string } }>();
const bodyHtml = computed(() => renderMarkdown(props.comment.body));
</script>

<template>
  <div class="comment" v-html="bodyHtml" />
</template>
