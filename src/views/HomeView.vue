<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { tools } from '@/router'
</script>

<template>
  <section class="home">
    <header class="intro">
      <h1>Playground</h1>
      <p>A grab-bag of small tools. Stupid simple things that scratch a real itch.</p>
    </header>
    <ul class="grid">
      <li v-for="tool in tools" :key="tool.to" class="card" :class="{ planned: tool.status === 'planned' }">
        <component :is="tool.status === 'ready' ? RouterLink : 'div'" :to="tool.to" class="card-link">
          <div class="card-head">
            <h2>{{ tool.name }}</h2>
            <span v-if="tool.status === 'planned'" class="badge">soon</span>
          </div>
          <p>{{ tool.blurb }}</p>
        </component>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.home {
  max-width: 880px;
  margin: 0 auto;
  padding: 48px 20px;
  width: 100%;
}

.intro h1 {
  margin: 0 0 8px;
  font-size: 28px;
}

.intro p {
  color: var(--text-dim);
  margin: 0 0 32px;
}

.grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  transition: border-color 0.15s, transform 0.15s;
}

.card:hover {
  border-color: var(--accent);
}

.card.planned {
  opacity: 0.6;
}

.card.planned:hover {
  border-color: var(--border);
  transform: none;
}

.card-link {
  display: block;
  padding: 18px;
  color: inherit;
}

.card-link:hover {
  text-decoration: none;
}

.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.card-head h2 {
  margin: 0;
  font-size: 16px;
}

.badge {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-faint);
  border: 1px solid var(--border);
  padding: 2px 6px;
  border-radius: 4px;
}

.card p {
  margin: 0;
  color: var(--text-dim);
  font-size: 13px;
}
</style>
