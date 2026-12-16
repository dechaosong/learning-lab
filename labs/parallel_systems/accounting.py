"""Explicit ideal training-state ledger, not FSDP/GPU peak measurement."""
def ledger(parameters=30,world=2):
 if parameters<1 or world<1 or parameters%world:raise ValueError('positive evenly divisible parameter count required')
 p=parameters*4;g=p;o=2*p
 return {'DDP':p+g+o,'ZeRO1':p+g+o//world,'ZeRO2':p+(g+o)//world,'ZeRO3':(p+g+o)//world,'scope':'FP32 P/G and Adam m/v only; no scalar steps, padding, activations, all-gather buffers or workspace'}
