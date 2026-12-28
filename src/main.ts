import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import 'element-plus/dist/index.css';
import './styles/theme.css';
import App from './App.vue';
import router from './router';
import { createPinia } from 'pinia';

const app = createApp(App);

app.use(createPinia());
app.use(router);
// 全量引入 Element Plus，并把内置文案（分页、空数据等）切换为中文
app.use(ElementPlus, { locale: zhCn });

app.mount('#app');
