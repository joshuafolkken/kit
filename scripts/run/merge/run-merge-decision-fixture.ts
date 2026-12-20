// Final replies shaped like the live #6253, #6255 and #6227 dispatch logs; the last carries the fixed
// stop mark (joshuafolkken/kit#10004) in place of the free-text wait it once matched.
const MESSAGES = [
	'既存描画を拡張して進めてよいですか？\n既存の描画に合わせる案を推奨します。',
	'どちらで進めますか？\n1. 計測を先に行う\n2. 同時実装する\nIssue に記録しました。',
	'目視確認をお願いしています。\n停止: 確認待ち',
]

function transcript(message: string): string {
	return [
		JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: message } }),
		JSON.stringify({ type: 'turn.completed' }),
	].join('\n')
}

const run_merge_decision_fixture = { MESSAGES, transcript }

export { run_merge_decision_fixture }
