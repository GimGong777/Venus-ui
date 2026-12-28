<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { Lock, User } from '@element-plus/icons-vue';
import { getErrorMessage } from '@/api/request';
import type { LoginRequest } from '@/api/types';
import { useAuthStore } from '@/store/auth';
import { validateForm } from '@/utils/common';

const REMEMBER_KEY = 'venus_login_username';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const rememberedUsername = localStorage.getItem(REMEMBER_KEY) || '';
const formRef = ref<FormInstance>();
const form = reactive<LoginRequest>({ username: rememberedUsername, password: '' });
const remember = ref(Boolean(rememberedUsername));
const rules: FormRules<LoginRequest> = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};
const submitting = ref(false);
/** 登录失败原因显示在表单内（登录接口不弹全局错误提示） */
const errorMessage = ref('');

/** 登录后回到来源页面；只允许站内路径，防止开放重定向 */
function safeRedirect(target: unknown): string {
  if (typeof target === 'string' && target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/login')) {
    return target;
  }
  return '/projects';
}

function forgotPassword(): void {
  ElMessage.info('请联系系统管理员重置密码');
}

async function submit(): Promise<void> {
  if (submitting.value) return;
  errorMessage.value = '';
  if (!(await validateForm(formRef.value))) return;
  submitting.value = true;
  try {
    const username = form.username.trim();
    await auth.login({ username, password: form.password });
    if (remember.value) {
      localStorage.setItem(REMEMBER_KEY, username);
    } else {
      localStorage.removeItem(REMEMBER_KEY);
    }
    await router.replace(safeRedirect(route.query.redirect));
  } catch (error) {
    errorMessage.value = getErrorMessage(error);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-shell">
      <!-- 左侧品牌视觉区 -->
      <aside class="login-brand">
        <div class="brand-top">
          <div class="brand-logo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
              />
            </svg>
          </div>
          <div>
            <h1 class="brand-title">Venus 测试平台</h1>
            <p class="brand-subtitle">企业级自动化测试平台</p>
          </div>
        </div>

        <div class="brand-main">
          <h2>让质量保障<br />更智能、更高效</h2>
          <p>一站式覆盖 API 接口、场景编排与 Web UI 自动化。支持变量提取、断言校验、任务执行与报告追踪。</p>
        </div>

        <div class="brand-stats">
          <div>
            <b>API</b>
            <span>接口与场景编排</span>
          </div>
          <div>
            <b>UI</b>
            <span>Web UI 自动化</span>
          </div>
          <div>
            <b>报告</b>
            <span>步骤明细与截图</span>
          </div>
        </div>
      </aside>

      <!-- 右侧表单区 -->
      <section class="login-panel">
        <div class="login-heading">
          <h3>账号登录</h3>
          <p>欢迎回来，请输入您的账号以进入工作台</p>
        </div>

        <el-alert v-if="errorMessage" type="error" :title="errorMessage" show-icon :closable="false" class="login-error" />

        <el-form ref="formRef" :model="form" :rules="rules" label-position="top" size="large" class="login-form" @submit.prevent="submit">
          <el-form-item label="用户名" prop="username">
            <el-input
              v-model="form.username"
              :prefix-icon="User"
              placeholder="请输入用户名"
              autocomplete="username"
              clearable
              @keyup.enter="submit"
            />
          </el-form-item>
          <el-form-item label="密码" prop="password">
            <el-input
              v-model="form.password"
              type="password"
              :prefix-icon="Lock"
              placeholder="请输入密码"
              autocomplete="current-password"
              show-password
              @keyup.enter="submit"
            />
          </el-form-item>
          <div class="login-options">
            <el-checkbox v-model="remember">记住用户名</el-checkbox>
            <button type="button" class="forgot-link" @click="forgotPassword">忘记密码？</button>
          </div>
          <el-button type="primary" class="login-button" native-type="submit" :loading="submitting">
            {{ submitting ? '登录中…' : '立即登录' }}
          </el-button>
        </el-form>

        <div class="login-hint">
          <svg class="hint-icon" viewBox="0 0 20 20" fill="currentColor">
            <path
              fill-rule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
              clip-rule="evenodd"
            />
          </svg>
          <span>首次使用请使用系统管理员分配的账号登录；登录后会自动恢复上次访问的页面。</span>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--el-bg-color-page);
}

.login-shell {
  display: grid;
  grid-template-columns: 5fr 7fr;
  width: 100%;
  max-width: 920px;
  overflow: hidden;
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  box-shadow: 0 20px 40px rgba(31, 45, 61, 0.12);
}

/* 左侧品牌视觉区 */
.login-brand {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 28px;
  min-height: 520px;
  padding: 40px;
  overflow: hidden;
  color: #fff;
  background: linear-gradient(135deg, #1d2b44 0%, #263e66 55%, #409eff 100%);
}

.login-brand::before,
.login-brand::after {
  content: '';
  position: absolute;
  border-radius: 50%;
  filter: blur(28px);
  pointer-events: none;
}

.login-brand::before {
  top: -48px;
  right: -48px;
  width: 192px;
  height: 192px;
  background: rgba(255, 255, 255, 0.1);
}

.login-brand::after {
  bottom: -56px;
  left: -40px;
  width: 224px;
  height: 224px;
  background: rgba(147, 197, 253, 0.15);
}

.brand-top,
.brand-main,
.brand-stats {
  position: relative;
  z-index: 1;
}

.brand-top {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex: none;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.2);
}

.brand-logo svg {
  width: 24px;
  height: 24px;
}

.brand-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.brand-subtitle {
  margin: 2px 0 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.9);
}

.brand-main h2 {
  margin: 0 0 12px;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.45;
}

.brand-main p {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: rgba(255, 255, 255, 0.9);
}

.brand-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding-top: 24px;
  border-top: 1px solid rgba(255, 255, 255, 0.15);
  text-align: center;
}

.brand-stats b {
  display: block;
  font-size: 18px;
  font-weight: 700;
}

.brand-stats span {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.8);
}

/* 右侧表单区 */
.login-panel {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 40px 48px;
}

.login-heading {
  margin-bottom: 24px;
}

.login-heading h3 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--el-text-color-primary);
}

.login-heading p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.login-error {
  margin-bottom: 16px;
}

.login-form :deep(.el-form-item__label) {
  margin-bottom: 6px;
  font-size: 14px;
  color: var(--el-text-color-regular);
}

.login-form :deep(.el-form-item) {
  margin-bottom: 18px;
}

.login-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: -4px 0 18px;
  font-size: 13px;
}

.forgot-link {
  padding: 0;
  border: none;
  background: none;
  color: var(--el-color-primary);
  font-size: 13px;
  cursor: pointer;
}

.forgot-link:hover {
  color: #337ecc;
}

.login-button {
  width: 100%;
  height: 40px;
  font-size: 14px;
  font-weight: 500;
}

.login-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 24px;
  padding: 10px 12px;
  border: 1px solid #d9ecff;
  border-radius: 4px;
  background: #ecf5ff;
  font-size: 12px;
  line-height: 1.5;
  color: #337ecc;
}

.hint-icon {
  width: 16px;
  height: 16px;
  flex: none;
  color: var(--el-color-primary);
}

@media (max-width: 820px) {
  .login-shell {
    grid-template-columns: 1fr;
    max-width: 420px;
  }

  .login-brand {
    display: none;
  }

  .login-panel {
    padding: 28px 24px;
  }
}
</style>
