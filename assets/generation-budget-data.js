const generationBudgetData = {
  "model_digest": "ebca6c3a2885500b4dc13adbd234da5f9b579670ba1a7add787d311b762897fb",
  "expected": {
    "start2-step1": [
      5,
      6,
      7,
      8,
      9,
      2,
      3,
      1
    ],
    "start2-step2": [
      6,
      8,
      2,
      4,
      6,
      8,
      2,
      1
    ],
    "start2-step3": [
      7,
      2,
      5,
      8,
      3,
      6,
      9,
      1
    ]
  },
  "trials": [
    {
      "template": "start2-step1",
      "mode": "greedy",
      "seed": 3,
      "outputs": [
        5,
        7,
        8,
        9,
        2,
        3,
        4,
        1
      ]
    },
    {
      "template": "start2-step1",
      "mode": "greedy",
      "seed": 11,
      "outputs": [
        5,
        7,
        8,
        9,
        2,
        3,
        4,
        1
      ]
    },
    {
      "template": "start2-step1",
      "mode": "greedy",
      "seed": 29,
      "outputs": [
        5,
        7,
        8,
        9,
        2,
        3,
        4,
        1
      ]
    },
    {
      "template": "start2-step1",
      "mode": "sample",
      "seed": 3,
      "outputs": [
        5,
        6,
        7,
        8,
        9,
        2,
        3,
        1
      ]
    },
    {
      "template": "start2-step1",
      "mode": "sample",
      "seed": 11,
      "outputs": [
        5,
        7,
        8,
        9,
        2,
        3,
        4,
        1
      ]
    },
    {
      "template": "start2-step1",
      "mode": "sample",
      "seed": 29,
      "outputs": [
        5,
        7,
        8,
        9,
        2,
        3,
        4,
        1
      ]
    },
    {
      "template": "start2-step2",
      "mode": "greedy",
      "seed": 3,
      "outputs": [
        7,
        9,
        3,
        5,
        7,
        9,
        3,
        1
      ]
    },
    {
      "template": "start2-step2",
      "mode": "greedy",
      "seed": 11,
      "outputs": [
        7,
        9,
        3,
        5,
        7,
        9,
        3,
        1
      ]
    },
    {
      "template": "start2-step2",
      "mode": "greedy",
      "seed": 29,
      "outputs": [
        7,
        9,
        3,
        5,
        7,
        9,
        3,
        1
      ]
    },
    {
      "template": "start2-step2",
      "mode": "sample",
      "seed": 3,
      "outputs": [
        5,
        7,
        9,
        3,
        5,
        7,
        9,
        1
      ]
    },
    {
      "template": "start2-step2",
      "mode": "sample",
      "seed": 11,
      "outputs": [
        5,
        7,
        9,
        3,
        5,
        7,
        9,
        1
      ]
    },
    {
      "template": "start2-step2",
      "mode": "sample",
      "seed": 29,
      "outputs": [
        5,
        7,
        9,
        3,
        5,
        7,
        9,
        1
      ]
    },
    {
      "template": "start2-step3",
      "mode": "greedy",
      "seed": 3,
      "outputs": [
        7,
        2,
        5,
        8,
        9,
        4,
        7,
        1
      ]
    },
    {
      "template": "start2-step3",
      "mode": "greedy",
      "seed": 11,
      "outputs": [
        7,
        2,
        5,
        8,
        9,
        4,
        7,
        1
      ]
    },
    {
      "template": "start2-step3",
      "mode": "greedy",
      "seed": 29,
      "outputs": [
        7,
        2,
        5,
        8,
        9,
        4,
        7,
        1
      ]
    },
    {
      "template": "start2-step3",
      "mode": "sample",
      "seed": 3,
      "outputs": [
        6,
        9,
        4,
        7,
        2,
        5,
        8,
        1
      ]
    },
    {
      "template": "start2-step3",
      "mode": "sample",
      "seed": 11,
      "outputs": [
        7,
        2,
        5,
        8,
        9,
        4,
        7,
        1
      ]
    },
    {
      "template": "start2-step3",
      "mode": "sample",
      "seed": 29,
      "outputs": [
        7,
        8,
        9,
        2,
        5,
        8,
        3,
        1
      ]
    }
  ]
};
if (typeof module !== 'undefined') module.exports = generationBudgetData;
