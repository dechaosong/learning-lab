"""Offline exact response replay; deliberately imports no neural framework."""
from contracts import digest
class Replay:
    name='recorded-response-replay-not-model'
    def __init__(self,records):self.saved=records;self.cursor=0;self.records=[]
    def choose(self,context,menu):
        if self.cursor>=len(self.saved):raise ValueError('replay_exhausted')
        record=self.saved[self.cursor]
        if record['context_sha256']!=digest(context) or record['menu_sha256']!=digest(menu):raise ValueError('replay_context_mismatch')
        self.cursor+=1;self.records.append(record);return record
