function range(limit){
	let result = [];
	for(var i = 0; i < limit; i++){
		result.push(i);
	}
	return result;
}

module.exports = {range};