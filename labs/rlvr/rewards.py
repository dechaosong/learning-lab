"""Training verifier and deliberately bad reward for adversarial diagnosis only."""
import re
def strict_reward(task,text):
    stripped=text.strip()
    if not re.fullmatch(r'(?:0|[1-9][0-9]*)',stripped):return 0
    expected=task['a']+task['b'] if task['op']=='+' else task['a']-task['b']
    return int(int(stripped)==expected)
def bad_reward(task,text):
    expected=task['a']+task['b'] if task['op']=='+' else task['a']-task['b']
    return int(str(expected) in text)+.1*text.count('<answer>')
