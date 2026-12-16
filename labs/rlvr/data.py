"""Public synthetic split identity is frozen before the first update."""
ROWS=[
 {'id':'T1','split':'train','a':2,'op':'+','b':3,'prompt':'What is 2 + 3? Answer with only the integer.'},
 {'id':'T2','split':'train','a':9,'op':'-','b':4,'prompt':'What is 9 - 4? Answer with only the integer.'},
 {'id':'H1','split':'heldout','a':1,'op':'+','b':2,'prompt':'What is 1 + 2? Answer with only the integer.'},
 {'id':'H2','split':'heldout','a':4,'op':'+','b':3,'prompt':'What is 4 + 3? Answer with only the integer.'},
 {'id':'H3','split':'heldout','a':9,'op':'-','b':2,'prompt':'What is 9 - 2? Answer with only the integer.'},
 {'id':'H4','split':'heldout','a':8,'op':'-','b':2,'prompt':'What is 8 - 2? Answer with only the integer.'}
]
