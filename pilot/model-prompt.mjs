export async function generateAdvice(pipeline, context, progress = () => {}) {
  const messages = [
    { role: 'system', content: context.policy + '用简短、自然的中文，回答给店长看。' },
    { role: 'user', content: context.prompt + '\n只输出三行：\n假设：一句审慎解释。\n动作：一句明确整改动作及复测方法。\n打法：从候选中选择一个已提供的打法编号。' }
  ];
  progress('正在根据证据与打法生成诊断…');
  const generate = async (input, max) => {
    const output = await pipeline(input, { max_new_tokens: max, do_sample: false, return_full_text: false, repetition_penalty: 1.12 });
    const content = output[0]?.generated_text;
    return (Array.isArray(content) ? content.at(-1)?.content : content || '').trim();
  };
  const text = await generate(messages, 142);
  const capture = (label) => new RegExp('(?:^|\\n)[ \\t]*(?:[-*]\\s*)?' + label + '[：:]([^\\n]+)', 'u').exec(text)?.[1]?.trim();
  const explanation = capture('(?:假设|解释|原因)') || text.split('\n').find(line=>/[\p{Script=Han}]/u.test(line)) || '';
  let action = capture('(?:动作|行动|整改)');
  if (!action || action.length < 4) {
    progress('正在生成验收与复测动作…');
    action = await generate([
      messages[0],
      { role: 'user', content: context.prompt + '\n写一句明确的门店整改动作和复测方法，直接给现场负责人。' }
    ], 72);
  }
  const outputIds = capture('打法')?.match(/T\d+/g) || text.match(/T\d+/g) || [];
  const allowed = context.tactics.map(item => item.id);
  const matched = [...new Set(outputIds.filter(id => allowed.includes(id)))].slice(0, 2);
  const evidence = context.facts.map(item => item.id);
  if (explanation.trim().length < 8 || !/[\p{Script=Han}]/u.test(explanation) || action.trim().length < 4 || !allowed.length) {
    throw new Error('模型未生成完整的中文诊断，可以重试');
  }
  return {
    provider: 'local', explanation: explanation.slice(0, 700), action: action.slice(0, 500),
    tactics: matched.length ? matched : allowed.slice(0, 1), evidence,
    tacticOrigin: matched.length ? 'model' : 'rule'
  };
}
