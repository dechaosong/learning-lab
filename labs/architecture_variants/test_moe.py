import unittest,torch,json,hashlib,subprocess,sys,tempfile
from pathlib import Path
from .moe import run,parameter_ledger
class MoETests(unittest.TestCase):
 def test_actual_weight_shapes_and_hypothetical_device_slots(self):
  r=run();self.assertEqual(r['parameter_shapes']['router'],{'weight':[2,4],'bias':None})
  self.assertEqual(r['logical_parameters'],{'router':8,'experts':68,'total':76})
  self.assertEqual(r['physical_parameter_slots'],{'EP_two_devices_router_replicated':84,'full_bank_two_devices':152})
  self.assertEqual(r['hypothetical_device_parameters'],{'expert_parallel':[42,42],'full_replication':[76,76]})
  self.assertEqual(r['active_parameters']['selected_per_token'],[42]*4)
  self.assertEqual(run(capacity=2,policy='drop')['active_parameters']['executed_per_token'],[42,42,25,25])
  # A different real tensor bank prevents a hard-coded fixture total from passing.
  bank=[(torch.empty(2,h),torch.empty(h),torch.empty(h,2),torch.empty(2)) for h in (1,4)]
  other=parameter_ledger(torch.empty(2,2),bank,[0,1])
  self.assertEqual(other['logical_parameters'],{'router':4,'experts':7+22,'total':33})
  self.assertEqual(other['hypothetical_device_parameters']['expert_parallel'],[11,26])
  self.assertEqual(other['physical_parameter_slots'],{'EP_two_devices_router_replicated':37,'full_bank_two_devices':66})
 def test_old_experiments_preserved_and_new_execution_retains_all_routes(self):
  path=Path(__file__).parent/'evidence/moe.json'
  self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),'663c71b209d62ed694562a428ff4b7f8bc7d5639b8bc7f563e28fde0b8ae79f1')
  for old in json.loads(path.read_text())['cases']:
   new=run(old['layout'],old['capacity'],old['policy'])
   for key in old:
    if key not in ('logical_parameters','physical_parameter_slots','torch'):
     self.assertEqual(new[key],old[key],(old['layout'],old['capacity'],old['policy'],key))
 def test_cli_refuses_existing_experiment_output(self):
  with tempfile.TemporaryDirectory() as d:
   target=Path(d)/'prior.json';target.write_text('preserved original')
   result=subprocess.run([sys.executable,'-B','-m','labs.architecture_variants.moe','--out',str(target)],cwd=Path(__file__).parents[2],capture_output=True,text=True)
   self.assertNotEqual(result.returncode,0);self.assertIn('output already exists',result.stderr)
   self.assertEqual(target.read_text(),'preserved original')
 def test_placement_equivalence_and_packet_reconstruction(self):
  a,b=run(),run('balanced');torch.testing.assert_close(torch.tensor(a['output']),torch.tensor(b['output']),atol=1e-12,rtol=0)
  result=[[0.,0.] for _ in range(4)]
  for p in a['packets']:
   for i in range(2):result[p['token']][i]+=p['weighted_output'][i]
  torch.testing.assert_close(torch.tensor(result),torch.tensor(a['output']))
 def test_independent_traffic(self):
  a,b=run(),run('balanced');self.assertEqual(a['requested_load'],[3,3,1,1]);self.assertEqual(a['traffic']['remote_branches'],6);self.assertEqual(a['traffic']['unique_token_destination'],4);self.assertEqual(a['traffic']['total_bytes'],216);self.assertEqual(b['traffic']['total_bytes'],144)
 def test_queue_preserves_and_drop_changes(self):
  full,queued,dropped=run(),run(capacity=2),run(capacity=2,policy='drop');self.assertEqual(queued['rounds'],2);self.assertEqual(dropped['dropped'],2);self.assertEqual(full['output'],queued['output']);self.assertNotEqual(full['output'],dropped['output']);self.assertEqual(sum(queued['device_accepted_branches']),8)
if __name__=='__main__':unittest.main()
