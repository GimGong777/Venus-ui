<script setup lang="ts">
import { computed, ref } from 'vue';
import type { FormInstance, FormItemRule } from 'element-plus';
import { UI_ACTION_GROUPS, UI_LOCATOR_OPTIONS, getUiActionDef, validateUiStepField } from '@/api/uiCase';
import type { UiStepField, UiStepValidationContext } from '@/api/uiCase';
import type { UiStepRequest } from '@/api/types';

type ValidatorCallback = (error?: string | Error) => void;

const props = defineProps<{
  /** venus.ui.agent.enabled：为 false 时 AI 动作分组置灰且不可选 */
  agentEnabled: boolean;
  /** 用例中已定义的变量名，用于校验 AI 指令里的 {参数} */
  definedVariables: string[];
}>();

/** 正在编辑的步骤（父组件传入的草稿，确认后由父组件写回步骤列表） */
const step = defineModel<UiStepRequest>({ required: true });

const formRef = ref<FormInstance>();

/** 花括号示例放在脚本里，避免被模板当成插值解析 */
const PARAM_HINT = '用 {参数} 引用用例变量，如：客户名称填 {username} 后保存';

const actionDef = computed(() => getUiActionDef(step.value.action));
const agentGroupDisabled = computed(() => !props.agentEnabled);

const locatorPlaceholder = computed(() => {
  const option = UI_LOCATOR_OPTIONS.find((item) => item.value === step.value.locatorType);
  return option?.placeholder ?? '请输入定位器值';
});

function fieldRule(field: UiStepField): FormItemRule {
  return {
    validator: (_rule: unknown, _value: unknown, callback: ValidatorCallback) => {
      const ctx: UiStepValidationContext = {
        agentEnabled: props.agentEnabled,
        definedVariables: props.definedVariables,
      };
      const message = validateUiStepField(step.value, field, ctx);
      callback(message ? new Error(message) : undefined);
    },
    trigger: 'change',
  };
}

/** 校验规则与 api/uiCase 里的 validateUiStepField 共用同一套规则，抽屉里即时提示，确认时整体校验 */
const rules = computed<Record<string, FormItemRule[]>>(() => ({
  name: [fieldRule('name')],
  action: [fieldRule('action')],
  locatorType: [fieldRule('locatorType')],
  locatorValue: [fieldRule('locatorValue')],
  inputValue: [fieldRule('inputValue')],
  timeoutMs: [fieldRule('timeoutMs')],
}));

/** 切换动作：动作不需要的定位器 / 输入值清空；有建议超时的动作预填超时 */
function onActionChange(action: string): void {
  const def = getUiActionDef(action);
  if (!def) return;
  if (!def.needsLocator) {
    step.value.locatorType = null;
    step.value.locatorValue = null;
  } else if (!step.value.locatorType) {
    step.value.locatorType = 'CSS';
  }
  if (!def.needsInput) step.value.inputValue = null;
  if (step.value.timeoutMs === null && def.defaultTimeoutMs !== null) step.value.timeoutMs = def.defaultTimeoutMs;
  formRef.value?.clearValidate();
}

function onTimeoutChange(value: number | undefined): void {
  step.value.timeoutMs = value ?? null;
}

/** 校验整个表单；不通过时返回 false（不抛异常） */
async function validate(): Promise<boolean> {
  if (!formRef.value) return false;
  try {
    await formRef.value.validate();
    return true;
  } catch {
    return false;
  }
}

defineExpose({ validate });
</script>

<template>
  <el-form ref="formRef" :model="step" :rules="rules" label-position="top" class="ui-step-editor" @submit.prevent>
    <el-form-item label="步骤名称" prop="name">
      <el-input v-model="step.name" maxlength="100" show-word-limit placeholder="如：输入用户名" />
    </el-form-item>

    <el-form-item label="动作" prop="action">
      <el-select :model-value="step.action" class="full" placeholder="请选择动作" @update:model-value="onActionChange">
        <el-option-group
          v-for="group in UI_ACTION_GROUPS"
          :key="group.group"
          :label="group.label"
          :disabled="group.group === 'agent' && agentGroupDisabled"
        >
          <el-option v-for="def in group.actions" :key="def.action" :label="def.label" :value="def.action" />
        </el-option-group>
      </el-select>
      <div v-if="agentGroupDisabled" class="form-hint">AI 步骤未启用（venus.ui.agent.enabled=false），无法选择 AGENT_* 动作</div>
      <div v-if="actionDef" class="form-hint">{{ actionDef.description }}</div>
    </el-form-item>

    <template v-if="actionDef?.needsLocator">
      <el-form-item label="定位器类型" prop="locatorType">
        <el-select v-model="step.locatorType" class="full" placeholder="请选择定位器类型">
          <el-option v-for="option in UI_LOCATOR_OPTIONS" :key="option.value" :label="option.label" :value="option.value">
            <span>{{ option.label }}</span>
            <span class="option-hint">{{ option.placeholder }}</span>
          </el-option>
        </el-select>
      </el-form-item>
      <el-form-item label="定位器值" prop="locatorValue">
        <el-input v-model="step.locatorValue" :placeholder="locatorPlaceholder" maxlength="500" class="mono" />
        <div class="form-hint">动作与断言要求定位器唯一匹配；匹配不到会轮询到超时，匹配到多个直接失败。</div>
      </el-form-item>
    </template>

    <el-form-item v-if="actionDef?.needsInput" :label="actionDef?.inputLabel" prop="inputValue">
      <el-input
        v-if="actionDef?.inputKind === 'textarea'"
        v-model="step.inputValue"
        type="textarea"
        :rows="4"
        maxlength="2000"
        show-word-limit
        :placeholder="actionDef?.inputPlaceholder"
      />
      <el-input v-else v-model="step.inputValue" maxlength="2000" :placeholder="actionDef?.inputPlaceholder" />
      <div v-if="actionDef?.group === 'agent'" class="form-hint">{{ PARAM_HINT }}</div>
    </el-form-item>

    <el-form-item label="步骤超时（毫秒）" prop="timeoutMs">
      <el-input-number
        :model-value="step.timeoutMs ?? undefined"
        :min="1000"
        :max="60000"
        :step="500"
        :precision="0"
        controls-position="right"
        placeholder="留空取用例默认"
        @update:model-value="onTimeoutChange"
      />
      <div class="form-hint">
        {{ step.action === 'WAIT' ? '固定等待的时长' : '留空则使用用例的步骤默认超时' }}，范围 1000 ~ 60000；AI 步骤建议 30000 以上。
      </div>
    </el-form-item>

    <el-form-item v-if="step.action !== 'SCREENSHOT'" label="成功后截图">
      <el-switch v-model="step.screenshot" />
      <span class="form-hint inline">步骤失败时总会自动截图</span>
    </el-form-item>

    <el-form-item label="启用">
      <el-switch v-model="step.enable" />
      <span class="form-hint inline">关闭后该步骤不会执行</span>
    </el-form-item>
  </el-form>
</template>

<style scoped>
.ui-step-editor {
  width: 100%;
}

.form-hint {
  width: 100%;
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.form-hint.inline {
  width: auto;
  margin-top: 0;
  margin-left: 8px;
}

.option-hint {
  float: right;
  margin-left: 16px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
