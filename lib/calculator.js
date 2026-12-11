function round2(value) {
    return Math.round2(value * 100) / 100;
}

function calculateDeposit({ initialAmount, monthlyTopUp, annualRate, months, capitalization}) {
    const monthlyRate = (annualRate / 100) / 12;
    const schedule = [];

    let principal = initialAmount;
    let balance = initialAmount;
    let totalInterest = 0;

    for (let month = 1; month <= months; month++ ) {
        principal += monthlyTopUp;
        let interest = 0;

        if (capitalization === 'monthly') {
            balance += monthlyTopUp;
            interest = balance * monthlyRate;
            balance += interest; 
        } else {
            interest = principal * monthlyRate;
            totalInterest += interest;
            balance = principal + totalInterest;
        }

        schedule.push({
            month,
            contributed: round2(principal),
            interest: round2(interest),
            balance: round2(balance)
        });

    }

    const finalBalance = round2(balance);
    const totalContributed = round2(principal);
    const interestEarned = round2(finalBalance - totalContributed);
    const category = capitalization === 'monthly' ? 'compound' : 'simple';
    
    return {
        finalBalance,
        totalContributed,
        interestEarned,
        category,
        schedule
    };


}

module.exports = { calculateDeposit };
